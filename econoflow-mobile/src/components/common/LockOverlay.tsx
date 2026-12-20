import React, { useEffect, useState, useCallback, useRef, useSyncExternalStore } from 'react';
import { AppState, AppStateStatus, StyleSheet, View, TouchableOpacity } from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as LocalAuthentication from 'expo-local-authentication';
import { useTranslation } from 'react-i18next';
import { useBiometricStore } from '../../store/biometricStore';
import { usePinStore } from '../../store/pinStore';
import { useLockStore } from '../../store/lockStore';
import { useAuthStore } from '../../store/authStore';
import {
  isSessionPromptAllowed,
  subscribeSessionState,
} from '../../navigation/sessionRoute';
import { GlassScreen } from './GlassScreen';
import { GlassCard } from './GlassCard';
import { useAuroraSkin } from '../../theme/useAuroraSkin';
import { PinDots, PinKeypad } from '../auth/PinKeypad';
import {
  MAX_BIOMETRIC_FAILURES,
  checkBiometricDevice,
  promptBiometric,
} from '../../utils/biometricPrompt';

const PIN_LENGTH_MAX = 6;
const MAX_ATTEMPTS = 5;

export const LockOverlay: React.FC = () => {
  const { t } = useTranslation();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { biometricEnabled } = useBiometricStore();
  const { hasPin, verifyPin, clearPin } = usePinStore();
  const { setUnlocked } = useLockStore();
  // Whether a lock is up at all. The overlay is only rendered while it is, but the *effects*
  // run on every mount of `App`'s tree, and the unlock gate releases the lock when it hands
  // the session over — that transition is what re-arms the effect above.
  const isLocked = useLockStore((s) => s.isLocked);
  const { clearAuth, isAuthenticated } = useAuthStore();
  const { clearBiometric } = useBiometricStore();
  // The overlay is for an already-running session. The unlock gate owns the first sensor
  // request, and this must react when the session moves between screens instead of reading
  // the route once at render/effect time.
  const sessionPromptAllowed = useSyncExternalStore(
    subscribeSessionState,
    isSessionPromptAllowed,
    isSessionPromptAllowed,
  );

  const [mode, setMode] = useState<'biometric' | 'pin'>(
    !biometricEnabled || !hasPin ? 'pin' : 'biometric'
  );
  const [pin, setPinValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [biometricAttempts, setBiometricAttempts] = useState(0);
  const inFlightRef = useRef(false);
  const attemptIdRef = useRef(0);
  const mountedRef = useRef(true);
  // The foreground state this overlay last saw, so only a background → active transition
  // re-opens the prompt (not every AppState event, e.g. Android's `blur`/`focus`).
  const appStateRef = useRef<AppStateStatus>((AppState.currentState ?? 'active') as AppStateStatus);

  const handleForgotPin = useCallback(() => {
    clearBiometric();
    clearPin();
    clearAuth();
  }, [clearBiometric, clearPin, clearAuth]);

  /**
   * One sensor attempt. The dialogs are opened in order, never together, and the keypad
   * only appears once the attempts are used up (#1052).
   */
  const attemptBiometric = useCallback(async (): Promise<void> => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const attempt = ++attemptIdRef.current;
    try {
      // The device checks are shared with the unlock gate, so "no sensor" and "no answer"
      // are classified the same way everywhere.
      const device = await checkBiometricDevice();
      if (!mountedRef.current || attempt !== attemptIdRef.current) return;
      if (!isSessionPromptAllowed()) return;

      if (!device.checked || !device.hasHardware || !device.isEnrolled) {
        // No sensor to use: the PIN is the lock by itself, no attempt spent.
        setBiometricAttempts(MAX_BIOMETRIC_FAILURES);
        setMode('pin');
        return;
      }

      const outcome = await promptBiometric(t('BiometricPromptReason'), t('ButtonCancel'));
      if (!mountedRef.current || attempt !== attemptIdRef.current) return;

      if (outcome === 'success') {
        setUnlocked();
        return;
      }

      // A prompt the system cancelled *for* the customer — the app went to the background
      // while it was up, or a system screen covered it — is not a failed attempt: the app is
      // still locked, and spending one of the three attempts would push a quick switch-back
      // onto the keypad. Coming back to the foreground asks again instead.
      if (outcome === 'cancelled') return;

      setBiometricAttempts((previous) => previous + 1);
      setMode('pin');
    } finally {
      if (attempt === attemptIdRef.current) inFlightRef.current = false;
    }
  }, [setUnlocked, t]);

  // The sensor prompt is an external side effect, so it is opened on a task rather than
  // synchronously in the effect body.
  //
  // The dependencies are the lock's *inputs* only. A failure must not re-arm the effect: it
  // would open a new prompt for every attempt and loop the sensor without the customer asking
  // (#1052). Only a return to the foreground re-asks, and the attempts counter is read through
  // a ref so the listener always sees its current value.
  const attemptsRef = useRef(biometricAttempts);
  useEffect(() => {
    attemptsRef.current = biometricAttempts;
  }, [biometricAttempts]);

  useEffect(() => {
    // Signed out: nothing to unlock, and no dialog over the Login screen.
    if (!isAuthenticated) return;
    // The session's unlock gate owns the sensor until Main is running (#1116). The overlay is
    // mounted by `App` for the whole tree, so without this it opened its *own* prompt on a
    // relaunch: two dialogs for one sensor, the customer's answer going to one of them, and a
    // prompt the system cancelled for the other. This is reactive: when the route or the
    // running-session state changes, a prompt that was merely scheduled is removed.
    if (!sessionPromptAllowed) return;
    if (!biometricEnabled || !hasPin) return;

    const prompt = () => {
      // The timeout may fire after a navigation that happened outside this component's
      // render (a focus transition, a sign-out, the next session starting).
      if (!isSessionPromptAllowed()) return;
      // Never a second prompt on top of one the customer has not answered yet: the OS would
      // stack the dialogs and the second would be answered by the first dismissal.
      if (inFlightRef.current) return;
      // The keypad owns the lock once the sensor ran out of attempts; it offers the way back.
      if (attemptsRef.current >= MAX_BIOMETRIC_FAILURES) return;
      void attemptBiometric();
    };

    const task = setTimeout(prompt, 0);

    // Coming back to the app asks again, without waiting for a tap: the overlay stays mounted
    // for as long as the app is locked, so this is the case a restart never reaches.
    const subscription = AppState.addEventListener('change', (next) => {
      const wasAway = appStateRef.current !== 'active';
      appStateRef.current = next;
      if (wasAway && next === 'active') prompt();
    });

    return () => {
      clearTimeout(task);
      subscription.remove();
      // Ownership moved away from the running session (or the lock changed): a prompt that
      // is still resolving must not be allowed to unlock, and the next owner starts clean.
      attemptIdRef.current += 1;
      inFlightRef.current = false;
      try {
        void LocalAuthentication.cancelAuthenticate?.()?.catch(() => undefined);
      } catch {
        // Best effort: nothing to clean up if the module cannot cancel.
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, biometricEnabled, hasPin, isLocked, sessionPromptAllowed]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      try {
        void LocalAuthentication.cancelAuthenticate?.()?.catch(() => undefined);
      } catch {
        // Best effort: nothing to clean up if the module cannot cancel.
      }
    };
  }, []);

  const handleDigit = useCallback(async (digit: string) => {
    setError(null);
    setPinValue((prev) => {
      if (prev.length >= PIN_LENGTH_MAX) return prev;
      const next = prev + digit;
      if (next.length >= 4) {
        setTimeout(async () => {
          const ok = await verifyPin(next);
          if (ok) {
            setUnlocked();
          } else {
            const newAttempts = attempts + 1;
            setAttempts(newAttempts);
            if (newAttempts >= MAX_ATTEMPTS) {
              setError(t('PinMaxAttempts'));
              setTimeout(() => handleForgotPin(), 2000);
            } else {
              setError(t('PinAttemptsRemaining', { count: MAX_ATTEMPTS - newAttempts }));
            }
            setPinValue('');
          }
        }, 200);
      }
      return next;
    });
  }, [verifyPin, setUnlocked, attempts, t, handleForgotPin]);

  const handleBackspace = useCallback(() => {
    setError(null);
    setPinValue((prev) => prev.slice(0, -1));
  }, []);

  const remaining = MAX_ATTEMPTS - attempts;

  // #1052: the sensor is the only way in while it has attempts left. The keypad is the
  // fallback, so it must not sit underneath the fingerprint dialog asking for both at
  // once: it is shown once the sensor failed `MAX_BIOMETRIC_FAILURES` times, or right away
  // when there is no sensor to use.
  const sensorAvailable = biometricEnabled && hasPin;
  const showKeypad = !sensorAvailable || biometricAttempts >= MAX_BIOMETRIC_FAILURES;
  // The retry panel belongs to the sensor, so it is shown while the prompt is in use — the
  // keypad, and with it the way back to the sensor, appears only once attempts run out.
  const biometricInUse = showKeypad && sensorAvailable;
  const showBiometricPanel = sensorAvailable && biometricAttempts < MAX_BIOMETRIC_FAILURES;

  // There is nothing to unlock while signed out — and nothing may cover the Login screen:
  // the lock store starts locked by design (so a relaunch cannot walk past the gate), and
  // this overlay is rendered for the whole app, so without this a fresh start showed a PIN
  // pad before anyone had signed in (#1052).
  //
  // The same rule covers the session's own unlock gate (#1116): a restart mounts the gate and
  // this overlay at the same moment, and the gate is the screen that asks the sensor and hands
  // the session over. Covering it — or opening a second sensor dialog on top of the gate's —
  // is what kept a restart from ever reaching the app. The overlay is for a session that is
  // already running; while the gate is in front, the gate is what the customer answers.
  if (!isAuthenticated) return null;

  if (!sessionPromptAllowed) return null;

  return (
    <View style={StyleSheet.absoluteFill} testID="lock-overlay">
      <GlassScreen dark={dark}>
        <View style={styles.container}>
          <LinearGradient
            colors={['#0f76a8', '#14c08a']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconWrap}
          >
            <MaterialCommunityIcons
              name={mode === 'biometric' ? 'fingerprint' : 'lock-outline'}
              size={48}
              color="#fff"
            />
          </LinearGradient>

          <Text style={[styles.title, { color: ink }]}>
            {mode === 'biometric' ? t('BiometricGateTitle') : t('PinEntryTitle')}
          </Text>
          <Text style={[styles.subtitle, { color: ink2 }]}>
            {mode === 'biometric' ? t('BiometricGateSubtitle') : t('PinEntrySubtitle')}
          </Text>

          {showKeypad && (
            <>
              <View testID="pin-keypad">
                <PinKeypad onDigit={handleDigit} onBackspace={handleBackspace} />
              </View>

              <PinDots length={pin.length} max={PIN_LENGTH_MAX} />

              {error && (
                <GlassCard dark={dark} radius={14} style={styles.errorCard}>
                  <Text style={styles.errorText}>{error}</Text>
                </GlassCard>
              )}

              {remaining < MAX_ATTEMPTS && remaining > 0 && (
                <Text style={[styles.attemptsText, { color: ink2 }]}>
                  {t('PinAttemptsRemaining', { count: remaining })}
                </Text>
              )}

              {biometricInUse && (
                <TouchableOpacity
                  onPress={() => { void attemptBiometric(); }}
                  activeOpacity={0.7}
                  style={styles.biometricRow}
                  testID="lock-use-biometric"
                >
                  <MaterialCommunityIcons name="fingerprint" size={22} color={ink2} />
                  <Text style={[styles.biometricText, { color: ink2 }]}>{t('BiometricUseInstead')}</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={handleForgotPin}
                activeOpacity={0.7}
                style={styles.forgotRow}
              >
                <Text style={[styles.forgotText, { color: ink2 }]}>
                  {t('PinForgot')}
                </Text>
              </TouchableOpacity>
            </>
          )}

          {showBiometricPanel && (
            <GlassCard dark={dark} radius={20} style={styles.card}>
              <View style={styles.buttonRow}>
                <View style={styles.retryBtn}>
                  <Text
                    style={[styles.retryText, { color: '#0f76a8' }]}
                    onPress={() => { void attemptBiometric(); }}
                  >
                    {t('BiometricUsePasscode')}
                  </Text>
                </View>
              </View>
            </GlassCard>
          )}
        </View>
      </GlassScreen>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  iconWrap: {
    width: 96,
    height: 96,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 32,
    opacity: 0.7,
  },
  errorCard: {
    width: '100%',
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: '#e74c3c',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  attemptsText: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 16,
    textAlign: 'center',
    opacity: 0.7,
  },
  card: {
    width: '100%',
    padding: 20,
  },
  buttonRow: {
    marginTop: 10,
  },
  retryBtn: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#0f76a840',
  },
  retryText: {
    fontSize: 15,
    fontWeight: '700',
  },
  biometricRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20, paddingVertical: 8 },
  biometricText: { fontSize: 14, fontWeight: '600' },
  forgotRow: {
    marginTop: 24,
    paddingVertical: 8,
  },
  forgotText: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
