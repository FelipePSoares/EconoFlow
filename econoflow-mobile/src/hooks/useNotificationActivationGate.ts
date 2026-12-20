import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { captureError } from '../monitoring/sentry';
import type { NotificationIssue } from '../store/notificationStore';
import {
  requestNotificationPermissionAndRegister,
  syncNotificationActivation,
} from './usePushNotifications';

export type NotificationGatePhase = 'checking' | 'blocked' | 'ready' | 'skipped';

export interface NotificationActivationGateState {
  visible: boolean;
  checking: boolean;
  working: boolean;
  issue: NotificationIssue | null;
  activate: () => Promise<void>;
  retry: () => Promise<void>;
  skip: () => void;
}

const isOpening = (phase: NotificationGatePhase): boolean =>
  phase === 'checking' || phase === 'blocked';

/**
 * Drives the final post-login gate.
 *
 * Mounting only checks the phone. The OS permission dialog belongs to the customer's
 * action, so nothing here calls the request path until `activate` is pressed. The gate
 * opens once the shared flow reports that the device is actually registered and the OS
 * can deliver notifications.
 *
 * The skip is deliberately component-local: the customer can enter the app for this
 * session, but the next login mounts the gate again and the phone is checked again.
 */
export const useNotificationActivationGate = (): NotificationActivationGateState => {
  const [phase, setPhase] = useState<NotificationGatePhase>('checking');
  const [issue, setIssue] = useState<NotificationIssue | null>(null);
  const [working, setWorking] = useState(false);
  const mounted = useRef(true);
  const phaseRef = useRef(phase);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const applyReview = useCallback((result: { ok: true } | { ok: false; issue: NotificationIssue }) => {
    if (!mounted.current) return;
    // A skip or a pass is final for this mounted session. A late native answer must not
    // close a gate the customer already dismissed or reopen one that has already opened.
    if (phaseRef.current === 'skipped' || phaseRef.current === 'ready') return;
    if (result.ok) {
      setIssue(null);
      setPhase('ready');
      phaseRef.current = 'ready';
      return;
    }
    setIssue(result.issue);
    setPhase('blocked');
    phaseRef.current = 'blocked';
  }, []);

  const runSync = useCallback(async () => {
    try {
      applyReview(await syncNotificationActivation());
    } catch (err) {
      captureError(err, { screen: 'NotificationActivationGate', action: 'sync' });
      if (mounted.current) {
        setIssue('query-failed');
        setPhase('blocked');
      }
    }
  }, [applyReview]);

  useEffect(() => {
    let active = true;
    syncNotificationActivation()
      .then((result) => {
        if (active) applyReview(result);
      })
      .catch((err: unknown) => {
        captureError(err, { screen: 'NotificationActivationGate', action: 'sync' });
        if (active) {
          setIssue('query-failed');
          setPhase('blocked');
        }
      });
    return () => {
      active = false;
    };
  }, [applyReview]);

  const runActivation = useCallback(async () => {
    if (working) return;
    setWorking(true);
    try {
      applyReview(await requestNotificationPermissionAndRegister({
        allowPermissionRequest: true,
      }));
    } catch (err) {
      captureError(err, { screen: 'NotificationActivationGate', action: 'activate' });
      if (mounted.current) {
        setIssue('query-failed');
        setPhase('blocked');
      }
    } finally {
      if (mounted.current) setWorking(false);
    }
  }, [applyReview, working]);

  useEffect(() => {
    // Only a gate that is currently open needs the phone-settings return check. A skipped
    // gate stays skipped for the session, and a passed gate does not come back mid-session.
    if (!isOpening(phase)) return;

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && phaseRef.current === 'blocked') {
        void runSync();
      }
    });
    return () => subscription.remove();
  }, [phase, runSync]);

  const skip = useCallback(() => {
    setPhase('skipped');
    phaseRef.current = 'skipped';
  }, []);

  return {
    visible: isOpening(phase),
    checking: phase === 'checking',
    working,
    issue,
    activate: runActivation,
    retry: runActivation,
    skip,
  };
};
