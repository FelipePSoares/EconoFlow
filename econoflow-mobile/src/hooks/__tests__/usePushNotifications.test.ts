import * as NotificationsApi from '../../api/notifications.api';
import { useNotificationStore } from '../../store/notificationStore';
import { act, renderHook } from '@testing-library/react-native';
import {
  openNotificationSettings,
  unregisterPushNotificationsAsync,
  usePushNotifications,
} from '../usePushNotifications';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../api/notifications.api', () => ({
  registerExpoPushToken: jest.fn(),
  unregisterExpoPushToken: jest.fn(),
}));

const mockGetPermissionsAsync = jest.fn();
const mockRequestPermissionsAsync = jest.fn();
const mockGetExpoPushTokenAsync = jest.fn();
const mockSetNotificationChannelAsync = jest.fn();
const mockGetNotificationChannelAsync = jest.fn();
let loadCount = 0;

jest.mock('expo-notifications', () => {
  loadCount += 1;
  return {
    getPermissionsAsync: (...args: unknown[]) => mockGetPermissionsAsync(...args),
    requestPermissionsAsync: (...args: unknown[]) => mockRequestPermissionsAsync(...args),
    getExpoPushTokenAsync: (...args: unknown[]) => mockGetExpoPushTokenAsync(...args),
    setNotificationChannelAsync: (...args: unknown[]) => mockSetNotificationChannelAsync(...args),
    getNotificationChannelAsync: (...args: unknown[]) => mockGetNotificationChannelAsync(...args),
    AndroidImportance: { NONE: 2, MAX: 7 },
  };
});

const mockIsDevice = { current: true };
jest.mock('expo-device', () => ({
  get isDevice() { return mockIsDevice.current; },
}));

jest.mock('expo', () => ({
  isRunningInExpoGo: () => false,
}));

const mockCaptureError = jest.fn();
jest.mock('../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

const permission = (status: string, canAskAgain = true) => ({
  status,
  canAskAgain,
  granted: status === 'granted',
});

describe('module loading', () => {
  it('does not resolve expo-notifications when the hook module is loaded', () => {
    // expo/expo#52175: Expo Go on Android never registers ExpoTopicSubscriptionModule,
    // and the package resolves it on import, so a module-scope import red-screens the app.
    expect(loadCount).toBe(0);
  });
});

describe('unregisterPushNotificationsAsync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (NotificationsApi.unregisterExpoPushToken as jest.Mock).mockReset();
  });

  it('calls the API and clears the local state', async () => {
    (NotificationsApi.unregisterExpoPushToken as jest.Mock).mockResolvedValue({ data: {} });
    const clear = jest.fn();

    await expect(
      unregisterPushNotificationsAsync('ExponentPushToken[abc]', clear),
    ).resolves.toEqual({ ok: true });

    expect(NotificationsApi.unregisterExpoPushToken).toHaveBeenCalledWith('ExponentPushToken[abc]');
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('does nothing when there is no token', async () => {
    const clear = jest.fn();

    await expect(unregisterPushNotificationsAsync(null, clear)).resolves.toEqual({ ok: true });
    expect(NotificationsApi.unregisterExpoPushToken).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it('reports failure but still clears the local token when the API fails', async () => {
    (NotificationsApi.unregisterExpoPushToken as jest.Mock).mockRejectedValue(new Error('offline'));
    const clear = jest.fn();

    await expect(
      unregisterPushNotificationsAsync('ExponentPushToken[abc]', clear),
    ).resolves.toEqual({ ok: false });

    expect(clear).toHaveBeenCalledTimes(1);
    expect(mockCaptureError).toHaveBeenCalled();
  });
});

describe('usePushNotifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useNotificationStore.setState({
      expoPushToken: null,
      notificationsEnabled: false,
      pushPermissionStatus: 'undetermined',
      canAskForPermission: true,
      activationIssue: null,
    });
    mockIsDevice.current = true;
    mockSetNotificationChannelAsync.mockResolvedValue(undefined);
    mockGetNotificationChannelAsync.mockResolvedValue({ id: 'default', importance: 7 });
    (NotificationsApi.registerExpoPushToken as jest.Mock).mockResolvedValue({ data: {} });
  });

  it('exposes the cause from the shared flow', async () => {
    useNotificationStore.setState({ activationIssue: 'channel-off' });

    const { result } = await renderHook(() => usePushNotifications());

    expect(result.current.activationIssue).toBe('channel-off');
    expect(result.current.notificationsEnabled).toBe(false);
  });

  it('restores the toggle and reports a failed disable', async () => {
    useNotificationStore.setState({
      expoPushToken: 'ExponentPushToken[abc]',
      notificationsEnabled: true,
    });
    (NotificationsApi.unregisterExpoPushToken as jest.Mock).mockRejectedValue(new Error('offline'));

    const { result } = await renderHook(() => usePushNotifications());
    await act(async () => {
      await result.current.unregisterPushNotifications();
    });

    expect(result.current.unregisterFailed).toBe(true);
    expect(useNotificationStore.getState().notificationsEnabled).toBe(true);
  });

  it('clears the failed-disable banner independently of the phone state', async () => {
    useNotificationStore.setState({
      expoPushToken: 'ExponentPushToken[abc]',
      notificationsEnabled: false,
    });

    const { result } = await renderHook(() => usePushNotifications());
    await act(async () => {
      useNotificationStore.setState({ activationIssue: 'channel-off' });
    });
    await act(async () => {
      result.current.clearUnregisterFailure();
    });

    expect(result.current.unregisterFailed).toBe(false);
    expect(result.current.activationIssue).toBe('channel-off');
  });

  it('runs the shared activation when the customer enables the toggle', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[abc]' });

    const { result } = await renderHook(() => usePushNotifications());
    await act(async () => {
      await result.current.registerPushNotifications();
    });

    expect(NotificationsApi.registerExpoPushToken).toHaveBeenCalled();
    expect(result.current.isRegistering).toBe(false);
  });

  it('rechecks the phone when the app returns from the background', async () => {
    const { AppState } = require('react-native');
    let listener: ((state: string) => void) | undefined;
    const remove = jest.fn();
    const addListener = jest.spyOn(AppState, 'addEventListener').mockImplementation(
      ((_event: string, callback: (state: string) => void) => {
        listener = callback;
        return { remove };
      }) as never,
    );
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[abc]' });

    const { unmount } = await renderHook(() => usePushNotifications());
    listener?.('background');
    await act(async () => {
      listener?.('active');
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(NotificationsApi.registerExpoPushToken).toHaveBeenCalled();
    await unmount();
    expect(remove).toHaveBeenCalled();
    addListener.mockRestore();
  });

  it('opens the app notification settings', () => {
    const { Linking } = require('react-native');
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);

    openNotificationSettings();

    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });
});
