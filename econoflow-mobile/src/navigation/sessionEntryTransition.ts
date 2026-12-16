import { AppState } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { SessionParamList } from './SessionNavigator';
import { trace } from '../diagnostics/trace';

export type SessionEntryTarget = 'Main' | 'Onboarding';

/**
 * The part of a session stack's navigation object the transition needs. Kept structural so
 * the transition can be driven by a small test double as well as by the native stack.
 */
export type SessionEntryNavigation = Pick<
  NativeStackNavigationProp<SessionParamList>,
  'reset' | 'isFocused' | 'addListener' | 'getState'
>;

interface Options {
  navigation: SessionEntryNavigation;
  setUnlocked: () => void;
  onFailure?: () => void;
}

export interface SessionEntryTransition {
  /** Resolves true when the target route is confirmed, false when cancelled or not applied. */
  enter(target: SessionEntryTarget): Promise<boolean>;
  /** Abandons a pending transition (the screen went away, or the session ended). */
  cancel(): void;
  /** Replaces the failure callback without rebuilding the transition. */
  setOnFailure(callback: (() => void) | undefined): void;
}

const isForeground = (state: string | null | undefined): boolean =>
  state !== 'background' && state !== 'inactive';

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });

/**
 * The one way out of an unlock screen into the signed-in app (#1116).
 *
 * A successful sensor answer arrives from a native callback. At that moment the system's
 * biometric dialog may still be closing and the Activity may still be reporting `inactive`
 * or `background`; dispatching the navigation there gives the tab navigator, its safe-area
 * frame, the blur target and the first data queries a window that is not the foreground. It
 * also makes a dropped navigation unrecoverable: the unlock screen has no code that checks
 * whether its own transition ever landed.
 *
 * So the transition owns those questions instead of the screens:
 *
 * - wait until the app is foreground and this navigator owns the focused screen;
 * - settle one frame, then unlock and dispatch exactly one reset;
 * - confirm the reset reached the target route, retry once if it did not, and report failure
 *   to the screen (which shows a retry action) instead of leaving it spinning.
 *
 * It is single-flight and idempotent: a duplicate biometric callback, or a re-render that
 * reconnects the same `onUnlocked` callback, cannot enter the app twice.
 */
export function createSessionEntryTransition({
  navigation,
  setUnlocked,
  onFailure,
}: Options): SessionEntryTransition {
  let sequence = 0;
  let inFlight = false;
  let entered = false;
  let activeRun: Promise<boolean> | null = null;
  let failureCallback = onFailure;
  let cancelForegroundWait: (() => void) | null = null;
  let cancelFocusWait: (() => void) | null = null;

  const cancelPendingWaits = () => {
    cancelForegroundWait?.();
    cancelFocusWait?.();
    cancelForegroundWait = null;
    cancelFocusWait = null;
  };

  const waitForForeground = (): Promise<boolean> =>
    new Promise((resolve) => {
      if (isForeground(AppState.currentState)) {
        resolve(true);
        return;
      }

      let settled = false;
      let subscription: { remove(): void } | null = null;
      const cleanup = () => {
        subscription?.remove();
        if (cancelForegroundWait === cancel) cancelForegroundWait = null;
      };
      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const cancel = () => finish(false);
      cancelForegroundWait = cancel;

      subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') finish(true);
      });
    });

  const waitForFocus = (): Promise<boolean> =>
    new Promise((resolve) => {
      if (navigation.isFocused?.() !== false) {
        resolve(true);
        return;
      }
      if (typeof navigation.addListener !== 'function') {
        resolve(false);
        return;
      }

      let settled = false;
      let unsubscribe: (() => void) | null = null;
      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        unsubscribe?.();
        if (cancelFocusWait === cancel) cancelFocusWait = null;
        resolve(result);
      };
      const cancel = () => finish(false);
      cancelFocusWait = cancel;

      unsubscribe = navigation.addListener('focus', () => finish(true));
    });

  const run = async (token: number, target: SessionEntryTarget): Promise<boolean> => {
    const current = () => sequence === token;
    // Read the foreground state once, then follow it with a listener. Reading
    // `AppState.currentState` after a frame makes the continuation depend on the module still
    // being loadable; a transition that is finishing as the app tears down has no business
    // touching it again. The listener dies with this transition.
    let foreground = isForeground(AppState.currentState);
    const appStateSubscription = AppState.addEventListener('change', (next) => {
      foreground = isForeground(next);
    });
    try {
      // A transition only exists while the app is in front. Coming back from the sensor is
      // exactly the moment it is not, and a biometric dialog can also be interrupted by the
      // app going away again. Always give the window one frame to settle before mounting Main:
      // the safe-area frame, blur target and first queries are read at mount, and the app may
      // report `active` before they are current.
      for (;;) {
        if (!foreground) {
          const ready = await waitForForeground();
          if (!ready || !current()) return false;
          foreground = true;
        }
        if (navigation.isFocused?.() === false) {
          if (!(await waitForFocus()) || !current()) return false;
        }
        await nextFrame();
        if (!current()) return false;
        if (!foreground) continue;
        if (navigation.isFocused?.() === false) continue;
        break;
      }

      trace('session.enter.dispatch', { target, active: foreground });
      setUnlocked();
      navigation.reset({ index: 0, routes: [{ name: target }] });

      if (typeof navigation.getState !== 'function') {
        // A navigation double without state support: the dispatch is all it can prove.
        entered = true;
        return true;
      }

      await nextFrame();
      if (!current()) return false;

      const state = navigation.getState();
      if (!state) {
        entered = true;
        return true;
      }
      if (state.routes[state.index]?.name === target) {
        entered = true;
        trace('session.enter.done', { target });
        return true;
      }

      // The action was not applied (the stack was still mounting, or the navigator no longer
      // owns this screen). One more try while this screen still owns the transition.
      trace('session.enter.retry', { target });
      navigation.reset({ index: 0, routes: [{ name: target }] });
      await nextFrame();
      if (!current()) return false;
      const after = navigation.getState();
      if (!after || after.routes[after.index]?.name === target) {
        entered = true;
        return true;
      }

      trace('session.enter.failed', { target });
      failureCallback?.();
      return false;
    } catch {
      if (current()) failureCallback?.();
      return false;
    } finally {
      appStateSubscription.remove();
    }
  };

  return {
    enter(target) {
      if (entered) return Promise.resolve(true);
      if (inFlight && activeRun) return activeRun;

      const token = sequence + 1;
      sequence = token;
      inFlight = true;
      trace('session.enter.requested', {
        target,
        active: isForeground(AppState.currentState),
        focused: navigation.isFocused?.() ?? true,
      });

      const promise = run(token, target).finally(() => {
        if (sequence === token) inFlight = false;
        if (activeRun === promise) activeRun = null;
      });
      activeRun = promise;
      return promise;
    },
    cancel() {
      sequence += 1;
      inFlight = false;
      activeRun = null;
      cancelPendingWaits();
    },
    setOnFailure(callback) {
      failureCallback = callback;
    },
  };
}
