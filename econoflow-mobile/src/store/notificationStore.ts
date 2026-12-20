import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import * as SecureStore from 'expo-secure-store';
import { captureError } from '../monitoring/sentry';

interface SecureStorage {
  getItem(name: string): Promise<string | null>;
  setItem(name: string, value: string): Promise<void>;
  removeItem(name: string): Promise<void>;
}

const secureStorage: SecureStorage = {
  getItem: (name) => SecureStore.getItemAsync(name),
  setItem: (name, value) => SecureStore.setItemAsync(name, value),
  removeItem: (name) => SecureStore.deleteItemAsync(name),
};

/**
 * Mirrors `expo-notifications`' permission status. Kept as a plain union so the store
 * stays importable outside the push flow — the package may not be loaded at module
 * scope on Expo Go (expo/expo#52175).
 */
export type PushPermissionStatus = 'granted' | 'denied' | 'undetermined';

/**
 * Why notifications are not active on this device. The OS state is the authority: the
 * store only mirrors it so the gate and Profile can describe the same cause.
 */
export type NotificationIssue =
  | 'permission-askable'
  | 'permission-blocked'
  | 'channel-off'
  | 'alerts-off'
  | 'device'
  | 'unavailable'
  | 'query-failed'
  | 'registration-failed';

export interface NotificationState {
  expoPushToken: string | null;
  /**
   * Derived, not authoritative: true only when the OS permission, Android channel/iOS
   * alerts can deliver notifications *and* the token was registered with the backend.
   */
  notificationsEnabled: boolean;
  /** Last permission status read from (or returned by) the OS. */
  pushPermissionStatus: PushPermissionStatus;
  /** Whether the OS can still show the permission dialog (`denied` + "don't ask again" = false). */
  canAskForPermission: boolean;
  /**
   * Last issue observed by the shared flow. Not persisted: the phone can change while the
   * app is closed, so every session checks the live state again.
   */
  activationIssue: NotificationIssue | null;
  setExpoPushToken: (token: string) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setPermissionState: (status: PushPermissionStatus, canAskAgain?: boolean) => void;
  setActivationIssue: (issue: NotificationIssue | null) => void;
  clearNotificationState: () => void;
}

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set) => ({
      expoPushToken: null,
      notificationsEnabled: false,
      pushPermissionStatus: 'undetermined',
      canAskForPermission: true,
      activationIssue: null,
      setExpoPushToken: (token) => set({ expoPushToken: token }),
      setNotificationsEnabled: (enabled) => set({ notificationsEnabled: enabled }),
      setPermissionState: (status, canAskAgain = true) =>
        set({ pushPermissionStatus: status, canAskForPermission: canAskAgain }),
      setActivationIssue: (issue) => set({ activationIssue: issue }),
      clearNotificationState: () =>
        set({
          expoPushToken: null,
          notificationsEnabled: false,
          activationIssue: null,
        }),
    }),
    {
      name: 'econoflow-notifications',
      storage: createJSONStorage(() => secureStorage),
      partialize: (state) => ({
        expoPushToken: state.expoPushToken,
        notificationsEnabled: state.notificationsEnabled,
        pushPermissionStatus: state.pushPermissionStatus,
        canAskForPermission: state.canAskForPermission,
      }),
      onRehydrateStorage: () => (_state, error) => {
        if (error) {
          captureError(error, { screen: 'notificationStore', action: 'rehydrate' });
        }
      },
    },
  ),
);
