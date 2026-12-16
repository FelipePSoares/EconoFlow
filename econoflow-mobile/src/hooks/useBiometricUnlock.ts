import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useTranslation } from 'react-i18next';
import { useBiometricStore } from '../store/biometricStore';
import { trace } from '../diagnostics/trace';

/**
 * How many times the sensor may fail before the app stops asking and leaves the PIN as the
 * only way in (#1052).
 */
export const MAX_BIOMETRIC_FAILURES = 3;

/**
 * Outcomes of `authenticateAsync` that end the prompt without the customer answering it.
 *
 * The sensor was never read, so nothing was proved against the customer: the app keeps the
 * lock (it is what dismissed the prompt) and asks again when it is back in front. A real
 * refusal (`authentication_failed`, `lockout`) still counts, and enough of them hand the
 * lock to the keypad.
 */
const COMPLETED_WITHOUT_ANSWER: ReadonlySet<string> = new Set([
  'system_cancel',
  'app_cancel',
  'user_cancel',
  'user_fallback',
]);

/** The app was away and is in front again: a prompt the system cancelled is owed anew. */
const isBackInFront = (previous: AppStateStatus, next: AppStateStatus): boolean =>
  previous !== 'active' && next === 'active';

/**
 * The one biometric prompt of the app. Every unlock screen uses it, so the sensor behaves
 * the same whether it is reached from the gate or from the PIN fallback:
 *
 * - with biometrics enabled it prompts **on its own**, and nothing else is shown next to
 *   it — the PIN is not a parallel option, it appears only once the sensor gave up;
 * - the prompt is opened at most once at a time: a second one would stack on top of an
 *   already-visible system dialog;
 * - when the screen that shows it is left, an in-flight prompt is cancelled, so the user
 *   is never holding a keypad with a fingerprint dialog still over it.
 */
export interface BiometricUnlock {
  /** Failures so far, out of `MAX_BIOMETRIC_FAILURES`. */
  failures: number;
  /** The sensor is out of attempts; the PIN takes over. */
  exhausted: boolean;
  /** The device cannot do biometrics at all (no hardware, nothing enrolled). */
  unavailable: boolean;
  /** The OS locked the sensor out; retrying in-app will not help. */
  lockedOut: boolean;
  /** A prompt is on screen. */
  prompting: boolean;
  /** How many attempts actually started (not merely requested it); a hardware refusal counts. */
  attemptCount: number;
  /** Whether a PIN may be offered right now. */
  canUsePin: boolean;
  /** Opens the prompt (the automatic first attempt). Resolves whether an attempt reached the sensor. */
  prompt: () => Promise<boolean>;
  /** A user-initiated attempt: clears the lockout and opens a new prompt. */
  retry: () => Promise<boolean>;
}

export interface BiometricUnlockOptions {
  /** `false` while the caller's own PIN fallback must not be offered yet. */
  escapeAvailable?: boolean;
  /**
   * `false` for a screen that shows the PIN: the prompt must never open on its own there,
   * only from an explicit "try biometrics again" (#1052).
   */
  autoPrompt?: boolean;
}

const noop = () => {};

export const useBiometricUnlock = (
  onUnlocked: () => void,
  options: BiometricUnlockOptions = {},
): BiometricUnlock => {
  const { t } = useTranslation();
  const biometricEnabled = useBiometricStore((s) => s.biometricEnabled);
  const [failures, setFailures] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [lockedOut, setLockedOut] = useState(false);
  const [prompting, setPrompting] = useState(false);
  // An attempt that never got as far as `prompting` (the scheduled task was stale, the screen
  // was remounted before it ran) must not look like an attempt the customer saw. The gate
  // uses this to decide whether to ask again, instead of treating the request as an answer.
  const [attemptCount, setAttemptCount] = useState(0);
  // Which attempt is current: a stale one that settles late must not touch the state.
  const attemptId = useRef(0);
  const mounted = useRef(true);
  // Read through a ref so a changing callback cannot restart or cancel a prompt.
  const onUnlockedRef = useRef(onUnlocked);
  useEffect(() => {
    onUnlockedRef.current = onUnlocked;
  }, [onUnlocked]);

  const autoPrompted = useRef(false);

  // The foreground state this hook last saw, so only a background → active transition
  // re-opens the prompt (not every AppState event, e.g. Android's `blur`/`focus`).
  const appStateRef = useRef<AppStateStatus>((AppState.currentState ?? 'active') as AppStateStatus);
  // Whether the last prompt ended because the system took it away, rather than because the
  // customer answered it. Only that kind is re-opened automatically on the way back.
  const interrupted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    // The listener below is registered once, for the life of the mount, and it judges a
    // transition from where the app *is* when the mount happens — never from a value
    // captured at first render. React replays the effects of an already-mounted screen
    // (StrictMode, or a re-render caused by something other than this component's own
    // state), and a value from before the app went to the background makes
    // "background → active" look like no transition at all: the prompt the customer is
    // owed when coming back would never open (#1116).
    appStateRef.current = (AppState.currentState ?? 'active') as AppStateStatus;
    // A fresh mount is a fresh unlock attempt: the automatic prompt is owed again.
    autoPrompted.current = false;
    return () => {
      mounted.current = false;
      // The cleanup also runs when React replays the effects of an already-mounted screen,
      // so the next mount starts a fresh ledger: an id counter shared across mounts would
      // make the new mount's first attempt look stale and never open the sensor (#1116).
      attemptId.current = 0;
      // Leave no dialog behind when this screen goes away (the call is optional: not every
      // expo-local-authentication build ships it).
      try {
        void LocalAuthentication.cancelAuthenticate?.()?.catch(noop);
      } catch {
        // Best effort: nothing to clean up if the module cannot cancel.
      }
    };
  }, []);

  const runPrompt = useCallback(async (explicit: boolean): Promise<boolean> => {
    // A new attempt is allowed even while an older one is still in flight: dismissing the
    // system dialog does not always settle the native promise, and a stuck flag would lock
    // the sensor out of the app for the rest of the session. The busy state is driven by
    // the mount, not by this flag, and the native module already serialises its dialogs.
    // Once the attempts are used up the PIN is the only way in; only a deliberate
    // "try biometrics again" may open one more prompt.
    trace('biometric.prompt.requested', { explicit, failures });
    if (!explicit && failures >= MAX_BIOMETRIC_FAILURES) {
      trace('biometric.prompt.skipped', { reason: 'exhausted', failures });
      return false;
    }
    const attempt = ++attemptId.current;
    // Opened on the next tick: the automatic attempt runs from an effect, and the busy
    // flags it sets here must not be a synchronous state write inside one.
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    if (!mounted.current || attempt !== attemptId.current) {
      trace('biometric.prompt.skipped', { reason: 'stale', mounted: mounted.current, attempt });
      return false;
    }
    setPrompting(true);
    setAttemptCount((previous) => previous + 1);
    // The user is trying again: the next failure must be judged on its own merits.
    setLockedOut(false);

    // A device question that never answered. It is not "no biometrics": calling it that
    // is final for the caller, and the next gate mount then went to the keypad even
    // though the sensor was there (#1116).
    let checked = false;
    let hasHardware = false;
    let isEnrolled = false;
    try {
      hasHardware = await LocalAuthentication.hasHardwareAsync();
      isEnrolled = hasHardware && await LocalAuthentication.isEnrolledAsync();
      checked = true;
    } catch {
      checked = false;
    }
    trace('biometric.device', { checked, hasHardware, isEnrolled, attempt });
    // A newer attempt owns the busy state: it must not be cleared from under it.
    if (!mounted.current || attempt !== attemptId.current) {
      trace('biometric.prompt.skipped', { reason: 'stale-after-device', attempt });
      return true;
    }

    if (!checked) {
      // The lock stays and the sensor can be asked again; a real refusal below still
      // counts towards the attempts.
      setPrompting(false);
      return true;
    }

    if (!hasHardware || !isEnrolled) {
      // Final for the caller: the PIN takes over (`BiometricGateScreen`).
      setPrompting(false);
      setUnavailable(true);
      return true;
    }

    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: t('BiometricPromptReason'),
        cancelLabel: t('ButtonCancel'),
        disableDeviceFallback: false,
      });
      // The restart path is the one that cannot be observed from outside the app: the sensor is
      // an OS dialog, so this line is what tells "the prompt was never answered" apart from
      // "it was answered and the callback did not open the app".
      if (result.success) {
        trace('biometric.result', { success: true, attempt });
      } else {
        trace('biometric.result', { success: false, error: result.error, attempt });
      }
      if (!mounted.current) return true;

      if (result.success) {
        onUnlockedRef.current();
        return true;
      }

      // The system dismissed the prompt for us (the app left the foreground, a system screen
      // covered it): no failed attempt, and the way back asks again.
      if (COMPLETED_WITHOUT_ANSWER.has(result.error ?? '')) {
        interrupted.current = true;
        return true;
      }

      interrupted.current = false;
      if (result.error === 'lockout') setLockedOut(true);
      setFailures((previous) => previous + 1);
    } catch (error) {
      // A sensor that refuses to answer is the same outcome for the user as a failure,
      // and it must not leave the screen waiting forever.
      trace('biometric.threw', { error: String(error), attempt });
      if (mounted.current) setFailures((previous) => previous + 1);
    } finally {
      if (mounted.current && attempt === attemptId.current) setPrompting(false);
    }
    return true;
  }, [failures, t]);

  const exhausted = failures >= MAX_BIOMETRIC_FAILURES;
  const canUsePin = options.escapeAvailable !== false || exhausted;

  const prompt = useCallback(() => runPrompt(false), [runPrompt]);
  const retry = useCallback(() => runPrompt(true), [runPrompt]);

  // Read through a ref by the AppState listener, which is registered once and must always
  // call the latest prompt (it closes over the current failure count).
  const promptRef = useRef(prompt);
  useEffect(() => {
    promptRef.current = prompt;
  }, [prompt]);



  // The first attempt is the automatic one; later attempts are user-initiated (`retry`).
  // `autoPrompted` is reset by the mount effect above, so a remount is owed a prompt again.
  const autoPromptEnabled = options.autoPrompt !== false;
  useEffect(() => {
    if (!autoPromptEnabled || autoPrompted.current) return;
    if (!biometricEnabled || unavailable || exhausted) return;
    autoPrompted.current = true;
    // Deferred by a task: opening the system dialog is an external side effect, and the
    // busy flags it sets must not be a synchronous state write inside an effect body.
    setTimeout(() => { void runPrompt(false); }, 0);
    // Only the switch matters: a failure is answered by the user, not by this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biometricEnabled, autoPromptEnabled]);

  // Coming back to the app asks again, on its own, when the prompt the system took away is
  // still the reason the app is locked: the customer opened the app to be let in, not to
  // press "try again". A prompt the customer answered (a real failure) is left as it is —
  // that is what `interrupted` separates.
  //
  // Deliberately not tied to `autoPrompt`: that option is about the *first* prompt of the
  // screen (the gate decides it itself, after its own checks), while this only revives a
  // prompt the customer had already seen and the system interrupted.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      const previous = appStateRef.current;
      appStateRef.current = next;
      if (!isBackInFront(previous, next)) return;
      if (!interrupted.current || !biometricEnabled) return;
      interrupted.current = false;
      void promptRef.current();
    });
    return () => subscription.remove();
    // Registered once: the listener reads the current state through the refs above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    failures,
    exhausted,
    unavailable,
    lockedOut,
    prompting,
    attemptCount,
    canUsePin,
    prompt,
    retry,
  };
};
