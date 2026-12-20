import { useNotificationStore } from '../notificationStore';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

describe('notificationStore', () => {
  beforeEach(() => {
    useNotificationStore.setState({
      expoPushToken: null,
      notificationsEnabled: false,
      pushPermissionStatus: 'undetermined',
      canAskForPermission: true,
      activationIssue: null,
    });
  });

  it('stores the push token and the active flag', () => {
    useNotificationStore.getState().setExpoPushToken('ExponentPushToken[abc]');
    useNotificationStore.getState().setNotificationsEnabled(true);

    expect(useNotificationStore.getState()).toMatchObject({
      expoPushToken: 'ExponentPushToken[abc]',
      notificationsEnabled: true,
    });
  });

  it('mirrors the OS permission and whether it can still be asked', () => {
    useNotificationStore.getState().setPermissionState('denied', false);

    expect(useNotificationStore.getState()).toMatchObject({
      pushPermissionStatus: 'denied',
      canAskForPermission: false,
    });
  });

  it('defaults canAskForPermission to true when the OS does not say otherwise', () => {
    useNotificationStore.getState().setPermissionState('granted');

    expect(useNotificationStore.getState().canAskForPermission).toBe(true);
  });

  it('keeps the current issue so the gate and Profile describe the same cause', () => {
    useNotificationStore.getState().setActivationIssue('channel-off');

    expect(useNotificationStore.getState().activationIssue).toBe('channel-off');

    useNotificationStore.getState().setActivationIssue(null);
    expect(useNotificationStore.getState().activationIssue).toBeNull();
  });

  it('reads the current issue from the live OS state, not persisted storage', () => {
    const options = (useNotificationStore as unknown as {
      persist: { getOptions: () => { partialize: (s: unknown) => Record<string, unknown> } };
    }).persist.getOptions();

    const persisted = options.partialize({
      ...useNotificationStore.getState(),
      activationIssue: 'channel-off',
    });

    expect(persisted).not.toHaveProperty('activationIssue');
    expect(persisted).toMatchObject({ notificationsEnabled: false });
  });

  it('clears the token, active flag and issue when the device is unregistered', () => {
    useNotificationStore.getState().setExpoPushToken('ExponentPushToken[abc]');
    useNotificationStore.getState().setNotificationsEnabled(true);
    useNotificationStore.getState().setActivationIssue('registration-failed');

    useNotificationStore.getState().clearNotificationState();

    expect(useNotificationStore.getState()).toMatchObject({
      expoPushToken: null,
      notificationsEnabled: false,
      activationIssue: null,
    });
    // The permission mirror belongs to the OS and survives a sign-out.
    expect(useNotificationStore.getState().pushPermissionStatus).toBe('undetermined');
  });
});
