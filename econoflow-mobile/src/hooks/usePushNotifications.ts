import { useState, useCallback, useEffect } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import * as Device from 'expo-device';
import type * as ExpoNotifications from 'expo-notifications';
import type { NotificationChannel } from 'expo-notifications';
import { registerExpoPushToken as apiRegister, unregisterExpoPushToken as apiUnregister } from '../api/notifications.api';
import { useNotificationStore } from '../store/notificationStore';
import type {
  NotificationIssue,
  PushPermissionStatus,
} from '../store/notificationStore';
import { captureError } from '../monitoring/sentry';

/** Android notification channel created before the permission is requested. */
export const NOTIFICATION_CHANNEL_ID = 'default';

/**
 * Expo Go on Android stopped shipping remote notifications in SDK 53: the native module
 * `ExpoTopicSubscriptionModule` is never registered there, so the package throws as soon
 * as it is loaded. Short-circuit before touching it — the lazy load below still throws in
 * Expo Go, and dereferencing the missing module would add a misleading
 * "Cannot read property 'getPermissionsAsync' of undefined" on top of the real error.
 */
function isPushUnavailable(): boolean {
  return Platform.OS === 'android' && isRunningInExpoGo();
}

/** Android 8.0 (API 26) introduced channels; older releases have only the app switch. */
function supportsNotificationChannels(): boolean {
  return Platform.OS === 'android' && Number(Platform.Version) >= 26;
}

/**
 * Loads expo-notifications on demand instead of at module scope.
 *
 * Expo Go on Android never registers `ExpoTopicSubscriptionModule`, and
 * expo-notifications resolves it with `requireNativeModule` the moment the package is
 * imported (expo/expo#52175). A top-level `import` is therefore hoisted into the app's
 * startup graph and red-screens every screen with "Cannot find native module
 * 'ExpoTopicSubscriptionModule'" before anything renders.
 *
 * A plain `require` (not `import()`) is deliberate: Metro turns `import()` into an async
 * chunk, which does not resolve reliably inside Expo Go, while `require` loads the module
 * synchronously only when a push flow actually runs.
 */
function loadNotifications(): typeof ExpoNotifications {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-notifications') as typeof ExpoNotifications;
}

export type NotificationReadinessIssue = Exclude<NotificationIssue, 'registration-failed'>;

export interface NotificationReadiness {
  ready: boolean;
  issue: NotificationReadinessIssue | null;
  permissionStatus: PushPermissionStatus;
  canAskAgain: boolean;
}

export type PushActivationResult =
  | { ok: true }
  | { ok: false; issue: NotificationIssue };

export type PushUnregistrationResult = { ok: true } | { ok: false };

const toPermissionStatus = (status: string): PushPermissionStatus =>
  status === 'granted' || status === 'denied' ? status : 'undetermined';

/**
 * Android's default channel must exist before the Android 13+ permission dialog is shown.
 * Creating an existing channel does not override a customer's later choice to mute it —
 * Android keeps that choice — which is why inspection reads it back separately.
 */
async function ensureNotificationChannel(
  Notifications: typeof ExpoNotifications,
): Promise<void> {
  if (Platform.OS !== 'android' || !Notifications?.setNotificationChannelAsync) {
    return;
  }

  await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
    name: 'Default',
    importance: Notifications.AndroidImportance?.MAX ?? 5,
  });
}

/** `true` only when the Android channel explicitly reports no importance. */
function isChannelDisabled(
  Notifications: typeof ExpoNotifications,
  channel: NotificationChannel | null,
): boolean {
  if (!channel) return false;
  const none = Notifications.AndroidImportance?.NONE ?? 2;
  return channel.importance === none;
}

/**
 * Records what the phone is actually able to deliver. The OS is the authority: this does
 * not open a permission dialog and does not register a token.
 *
 * A channel-off block is only returned when the channel exists and Android reports
 * `importance === NONE`. A missing channel is recreated, and an unavailable query is
 * reported as `query-failed` instead of pretending notifications are off.
 */
export async function inspectNotificationReadiness(): Promise<NotificationReadiness> {
  const store = useNotificationStore.getState();
  const permissionStatus = store.pushPermissionStatus;
  const canAskAgain = store.canAskForPermission;

  const blocked = (
    issue: NotificationReadinessIssue,
    status: PushPermissionStatus = permissionStatus,
    canAsk = canAskAgain,
  ): NotificationReadiness => {
    if (issue !== 'query-failed') {
      store.setNotificationsEnabled(false);
    }
    store.setPermissionState(status, canAsk);
    store.setActivationIssue(issue);
    return { ready: false, issue, permissionStatus: status, canAskAgain: canAsk };
  };

  if (!Device.isDevice) {
    return blocked('device');
  }

  if (isPushUnavailable()) {
    return blocked('unavailable');
  }

  try {
    const Notifications = loadNotifications();
    if (!Notifications?.getPermissionsAsync) {
      return blocked('query-failed');
    }

    const permission = await Notifications.getPermissionsAsync();
    const status = toPermissionStatus(permission.status);
    const canAsk = permission.canAskAgain !== false;
    store.setPermissionState(status, canAsk);

    if (status !== 'granted') {
      const issue: NotificationReadinessIssue =
        status === 'undetermined' && canAsk ? 'permission-askable' : 'permission-blocked';
      store.setNotificationsEnabled(false);
      store.setActivationIssue(issue);
      return { ready: false, issue, permissionStatus: status, canAskAgain: canAsk };
    }

    if (supportsNotificationChannels()) {
      if (Notifications.getNotificationChannelAsync) {
        let channel = await Notifications.getNotificationChannelAsync(NOTIFICATION_CHANNEL_ID);
        if (!channel) {
          await ensureNotificationChannel(Notifications);
          channel = await Notifications.getNotificationChannelAsync(NOTIFICATION_CHANNEL_ID);
        }
        if (!channel) {
          return blocked('query-failed', status, canAsk);
        }
        if (isChannelDisabled(Notifications, channel)) {
          return blocked('channel-off', status, canAsk);
        }
      } else {
        // Older native modules cannot read channels; still make sure the default exists.
        await ensureNotificationChannel(Notifications);
      }
    }

    const alertsExplicitlyOff = Platform.OS === 'ios'
      && permission.ios?.allowsAlert === false;
    if (alertsExplicitlyOff) {
      return blocked('alerts-off', status, canAsk);
    }

    store.setActivationIssue(null);
    return { ready: true, issue: null, permissionStatus: status, canAskAgain: canAsk };
  } catch (err) {
    // A failed query is not a revocation: keep the previous active state and report an
    // error the customer can retry instead of sending them to the wrong phone setting.
    // eslint-disable-next-line no-console
    console.error('[PushNotifications] Delivery inspection failed', err);
    captureError(err, { screen: 'usePushNotifications', action: 'inspect' });
    store.setActivationIssue('query-failed');
    return {
      ready: false,
      issue: 'query-failed',
      permissionStatus,
      canAskAgain,
    };
  }
}

/**
 * The shared activation path. It inspects the phone first, asks for permission only when
 * the customer requested it, and registers a token only once the OS can deliver alerts.
 * A blocked channel, disabled iOS alerts and a denied permission never touch the backend.
 */
async function activatePushNotifications(
  allowPermissionRequest: boolean,
): Promise<PushActivationResult> {
  let readiness = await inspectNotificationReadiness();

  if (!readiness.ready && readiness.issue === 'permission-askable' && allowPermissionRequest) {
    try {
      const Notifications = loadNotifications();
      await ensureNotificationChannel(Notifications);
      const { status, canAskAgain } = await Notifications.requestPermissionsAsync();
      const permissionStatus = toPermissionStatus(status);
      useNotificationStore.getState().setPermissionState(
        permissionStatus,
        canAskAgain !== false,
      );

      if (permissionStatus !== 'granted') {
        readiness = {
          ready: false,
          issue: 'permission-blocked',
          permissionStatus,
          canAskAgain: canAskAgain !== false,
        };
        useNotificationStore.getState().setNotificationsEnabled(false);
        useNotificationStore.getState().setActivationIssue('permission-blocked');
        return { ok: false, issue: 'permission-blocked' };
      }

      readiness = await inspectNotificationReadiness();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[PushNotifications] Permission request failed', err);
      captureError(err, { screen: 'usePushNotifications', action: 'requestPermission' });
      useNotificationStore.getState().setActivationIssue('query-failed');
      return { ok: false, issue: 'query-failed' };
    }
  }

  if (!readiness.ready) {
    const issue = readiness.issue ?? 'query-failed';
    useNotificationStore.getState().setActivationIssue(issue);
    return { ok: false, issue };
  }

  if (readiness.permissionStatus !== 'granted') {
    useNotificationStore.getState().setActivationIssue('permission-blocked');
    return { ok: false, issue: 'permission-blocked' };
  }

  try {
    const Notifications = loadNotifications();
    const tokenData = await Notifications.getExpoPushTokenAsync();
    const token = tokenData.data;
    const deviceName = Platform.OS === 'ios' ? 'iOS' : 'Android';

    try {
      await apiRegister(token, deviceName);
    } catch (err) {
      // Only the backend call is a registration failure: everything thrown before it is a
      // local/native failure, which the UI words differently.
      // eslint-disable-next-line no-console
      console.error('[PushNotifications] Registration failed', err);
      captureError(err, { screen: 'usePushNotifications', action: 'register' });
      useNotificationStore.getState().setNotificationsEnabled(false);
      useNotificationStore.getState().setActivationIssue('registration-failed');
      return { ok: false, issue: 'registration-failed' };
    }

    const store = useNotificationStore.getState();
    store.setExpoPushToken(token);
    store.setNotificationsEnabled(true);
    store.setActivationIssue(null);
    return { ok: true };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[PushNotifications] Registration failed', err);
    captureError(err, { screen: 'usePushNotifications', action: 'register' });
    useNotificationStore.getState().setNotificationsEnabled(false);
    useNotificationStore.getState().setActivationIssue('registration-failed');
    return { ok: false, issue: 'registration-failed' };
  }
}

let activationInFlight: {
  allowPermissionRequest: boolean;
  promise: Promise<PushActivationResult>;
} | null = null;

function runActivation(allowPermissionRequest: boolean): Promise<PushActivationResult> {
  if (activationInFlight) {
    if (!allowPermissionRequest || activationInFlight.allowPermissionRequest) {
      return activationInFlight.promise;
    }
    // A background check must not swallow the customer's explicit request to ask the OS.
    return activationInFlight.promise.then(() => runActivation(allowPermissionRequest));
  }

  const promise = activatePushNotifications(allowPermissionRequest);
  activationInFlight = { allowPermissionRequest, promise };
  const clear = () => {
    if (activationInFlight?.promise === promise) activationInFlight = null;
  };
  promise.then(clear, clear);
  return promise;
}

/**
 * Activates notifications from an explicit customer action. The OS dialog is only opened
 * when the permission can still be asked; all other blockers return their cause.
 */
export function requestNotificationPermissionAndRegister(
  options: { allowPermissionRequest?: boolean } = {},
): Promise<PushActivationResult> {
  return runActivation(options.allowPermissionRequest ?? true);
}

/**
 * Re-reads the phone and makes the registration true when it is safe to do so. It never
 * opens a permission dialog: that belongs to an explicit activation action. A healthy,
 * already-registered device therefore costs only the local OS checks.
 */
export async function syncNotificationActivation(): Promise<PushActivationResult> {
  if (activationInFlight) {
    return activationInFlight.promise;
  }

  const readiness = await inspectNotificationReadiness();
  if (!readiness.ready) {
    return { ok: false, issue: readiness.issue ?? 'query-failed' };
  }

  const store = useNotificationStore.getState();
  if (store.notificationsEnabled && store.expoPushToken) {
    return { ok: true };
  }

  return runActivation(false);
}

/** Opens the OS notification settings for this app (the only fix once "don't ask again"). */
export function openNotificationSettings(): void {
  Linking.openSettings().catch((err) => {
    captureError(err, { screen: 'usePushNotifications', action: 'openSettings' });
  });
}

export async function unregisterPushNotificationsAsync(
  expoPushToken: string | null,
  clearNotificationState: () => void,
): Promise<PushUnregistrationResult> {
  if (!expoPushToken) {
    return { ok: true };
  }

  try {
    await apiUnregister(expoPushToken);
    return { ok: true };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[PushNotifications] Unregistration failed', err);
    captureError(err, { screen: 'usePushNotifications', action: 'unregister' });
    return { ok: false };
  } finally {
    // The local token is gone either way: retrying a removal the server already
    // performed would fail forever, so the device stops believing it is subscribed.
    clearNotificationState();
  }
}

export const usePushNotifications = () => {
  const [isRegistering, setIsRegistering] = useState(false);
  const [isUnregistering, setIsUnregistering] = useState(false);
  const [unregisterFailed, setUnregisterFailed] = useState(false);

  const expoPushToken = useNotificationStore((s) => s.expoPushToken);
  const notificationsEnabled = useNotificationStore((s) => s.notificationsEnabled);
  const pushPermissionStatus = useNotificationStore((s) => s.pushPermissionStatus);
  const canAskForPermission = useNotificationStore((s) => s.canAskForPermission);
  const activationIssue = useNotificationStore((s) => s.activationIssue);
  const setExpoPushToken = useNotificationStore((s) => s.setExpoPushToken);
  const setNotificationsEnabled = useNotificationStore((s) => s.setNotificationsEnabled);
  const clearNotificationState = useNotificationStore((s) => s.clearNotificationState);

  const registerPushNotifications = useCallback(async () => {
    setIsRegistering(true);
    setUnregisterFailed(false);
    try {
      return await requestNotificationPermissionAndRegister({
        allowPermissionRequest: true,
      });
    } finally {
      setIsRegistering(false);
    }
  }, []);

  /**
   * Re-reads the phone. It runs on Profile mount and whenever the app returns from the
   * background, so a permission or channel changed in the phone settings is reflected
   * without a relaunch. When the phone is ready but this device is not registered, the
   * activation path completes; otherwise it only reports the cause.
   */
  const syncPermissionState = useCallback(async () => {
    return syncNotificationActivation();
  }, []);

  useEffect(() => {
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && previousState !== 'active') {
        void syncPermissionState();
      }
      previousState = nextState;
    });
    return () => subscription.remove();
  }, [syncPermissionState]);

  const unregisterPushNotifications = useCallback(async () => {
    setIsUnregistering(true);
    setUnregisterFailed(false);
    try {
      const result = await unregisterPushNotificationsAsync(expoPushToken, clearNotificationState);
      if (!result.ok) {
        // The local state was cleared anyway, so the toggle would read OFF while
        // the server still has the token; say so instead of failing silently.
        setUnregisterFailed(true);
        setNotificationsEnabled(true);
        setExpoPushToken(expoPushToken ?? '');
      }
      return result;
    } finally {
      setIsUnregistering(false);
    }
  }, [expoPushToken, clearNotificationState, setNotificationsEnabled, setExpoPushToken]);

  const clearUnregisterFailure = useCallback(() => {
    setUnregisterFailed(false);
  }, []);

  return {
    notificationsEnabled,
    pushPermissionStatus,
    canAskForPermission,
    activationIssue,
    isRegistering,
    isUnregistering,
    unregisterFailed,
    registerPushNotifications,
    unregisterPushNotifications,
    syncPermissionState,
    clearUnregisterFailure,
  };
};
