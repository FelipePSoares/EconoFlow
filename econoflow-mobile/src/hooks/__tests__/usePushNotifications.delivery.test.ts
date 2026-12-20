import * as NotificationsApi from '../../api/notifications.api';
import { useNotificationStore } from '../../store/notificationStore';
import {
  inspectNotificationReadiness,
  requestNotificationPermissionAndRegister,
  syncNotificationActivation,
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

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: (...args: unknown[]) => mockGetPermissionsAsync(...args),
  requestPermissionsAsync: (...args: unknown[]) => mockRequestPermissionsAsync(...args),
  getExpoPushTokenAsync: (...args: unknown[]) => mockGetExpoPushTokenAsync(...args),
  setNotificationChannelAsync: (...args: unknown[]) => mockSetNotificationChannelAsync(...args),
  getNotificationChannelAsync: (...args: unknown[]) => mockGetNotificationChannelAsync(...args),
  AndroidImportance: { NONE: 2, MAX: 7 },
}));

const mockIsDevice = { current: true };
jest.mock('expo-device', () => ({
  get isDevice() { return mockIsDevice.current; },
}));

const mockIsRunningInExpoGo = { current: false };
jest.mock('expo', () => ({
  get isRunningInExpoGo() { return () => mockIsRunningInExpoGo.current; },
}));

const mockPlatform: { OS: string; Version: number | string } = { OS: 'android', Version: 33 };
jest.mock('react-native', () => ({
  Platform: {
    get OS() { return mockPlatform.OS; },
    get Version() { return mockPlatform.Version; },
  },
}));

const mockCaptureError = jest.fn();
jest.mock('../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

const permission = (status: string, canAskAgain = true, extra: Record<string, unknown> = {}) => ({
  status,
  canAskAgain,
  granted: status === 'granted',
  ...extra,
});

const resetStore = () => {
  useNotificationStore.setState({
    expoPushToken: null,
    notificationsEnabled: false,
    pushPermissionStatus: 'undetermined',
    canAskForPermission: true,
    activationIssue: null,
  });
};

describe('notification delivery inspection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPermissionsAsync.mockReset();
    mockRequestPermissionsAsync.mockReset();
    mockGetNotificationChannelAsync.mockReset();
    mockGetExpoPushTokenAsync.mockReset();
    resetStore();
    mockIsDevice.current = true;
    mockIsRunningInExpoGo.current = false;
    mockPlatform.OS = 'android';
    mockPlatform.Version = 33;
    mockSetNotificationChannelAsync.mockResolvedValue(undefined);
    mockGetNotificationChannelAsync.mockResolvedValue({ id: 'default', importance: 7 });
    (NotificationsApi.registerExpoPushToken as jest.Mock).mockReset();
  });

  it('reports a permission that can still be asked without opening the OS dialog', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('undetermined'));

    const result = await inspectNotificationReadiness();

    expect(result).toMatchObject({ ready: false, issue: 'permission-askable' });
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    expect(useNotificationStore.getState().activationIssue).toBe('permission-askable');
    expect(useNotificationStore.getState().notificationsEnabled).toBe(false);
  });

  it('treats a denied permission as needing the phone settings, not another dialog', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('denied', true));

    const result = await inspectNotificationReadiness();

    expect(result.issue).toBe('permission-blocked');
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('detects an Android notification channel the customer turned off', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetNotificationChannelAsync.mockResolvedValue({ id: 'default', importance: 2 });
    useNotificationStore.setState({ notificationsEnabled: true, expoPushToken: 'ExponentPushToken[abc]' });

    const result = await inspectNotificationReadiness();

    expect(result).toMatchObject({ ready: false, issue: 'channel-off' });
    expect(useNotificationStore.getState().notificationsEnabled).toBe(false);
    expect(NotificationsApi.registerExpoPushToken).not.toHaveBeenCalled();
  });

  it('reads the existing channel without overwriting the customer\u2019s choice', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));

    await inspectNotificationReadiness();

    expect(mockGetNotificationChannelAsync).toHaveBeenCalledWith('default');
    expect(mockSetNotificationChannelAsync).not.toHaveBeenCalled();
  });

  it('creates the default channel when it is missing', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetNotificationChannelAsync
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'default', importance: 7 });

    const result = await inspectNotificationReadiness();

    expect(mockSetNotificationChannelAsync).toHaveBeenCalledWith(
      'default',
      expect.objectContaining({ importance: expect.anything() }),
    );
    expect(result.ready).toBe(true);
  });

  it('does not report a blocker when the channel cannot be read at all', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetNotificationChannelAsync.mockRejectedValue(new Error('channel query failed'));
    useNotificationStore.setState({ notificationsEnabled: true });

    const result = await inspectNotificationReadiness();

    expect(result).toMatchObject({ ready: false, issue: 'query-failed' });
    expect(useNotificationStore.getState().notificationsEnabled).toBe(true);
  });

  it('detects iOS alerts turned off while the permission itself is granted', async () => {
    mockPlatform.OS = 'ios';
    mockPlatform.Version = '18.0';
    mockGetPermissionsAsync.mockResolvedValue(permission('granted', true, {
      ios: { status: 2, allowsAlert: false },
    }));

    const result = await inspectNotificationReadiness();

    expect(result).toMatchObject({ ready: false, issue: 'alerts-off' });
  });

  it('does not treat an older iOS response without alert details as blocked', async () => {
    mockPlatform.OS = 'ios';
    mockPlatform.Version = '18.0';
    mockGetPermissionsAsync.mockResolvedValue(permission('granted', true, {
      ios: { status: 2 },
    }));

    const result = await inspectNotificationReadiness();

    expect(result).toMatchObject({ ready: true, issue: null });
  });

  it('reports simulator and Expo Go devices explicitly', async () => {
    mockIsDevice.current = false;

    expect(await inspectNotificationReadiness()).toMatchObject({
      ready: false,
      issue: 'device',
    });

    mockIsDevice.current = true;
    mockIsRunningInExpoGo.current = true;

    expect(await inspectNotificationReadiness()).toMatchObject({
      ready: false,
      issue: 'unavailable',
    });
  });
});

describe('notification activation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPermissionsAsync.mockReset();
    mockRequestPermissionsAsync.mockReset();
    mockGetNotificationChannelAsync.mockReset();
    mockGetExpoPushTokenAsync.mockReset();
    resetStore();
    mockIsDevice.current = true;
    mockIsRunningInExpoGo.current = false;
    mockPlatform.OS = 'android';
    mockPlatform.Version = 33;
    mockSetNotificationChannelAsync.mockResolvedValue(undefined);
    mockGetNotificationChannelAsync.mockResolvedValue({ id: 'default', importance: 7 });
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    (NotificationsApi.registerExpoPushToken as jest.Mock).mockResolvedValue({ data: {} });
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[abc]' });
  });

  it('registers the token when every phone prerequisite is satisfied', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));

    const result = await syncNotificationActivation();

    expect(result).toEqual({ ok: true });
    expect(NotificationsApi.registerExpoPushToken).toHaveBeenCalledWith(
      'ExponentPushToken[abc]',
      'Android',
    );
    expect(useNotificationStore.getState()).toMatchObject({
      notificationsEnabled: true,
      activationIssue: null,
    });
  });

  it('never requests permission or registers while the channel is off', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetNotificationChannelAsync.mockResolvedValue({ id: 'default', importance: 2 });

    const result = await syncNotificationActivation();

    expect(result).toEqual({ ok: false, issue: 'channel-off' });
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    expect(NotificationsApi.registerExpoPushToken).not.toHaveBeenCalled();
    expect(useNotificationStore.getState().notificationsEnabled).toBe(false);
  });

  it('asks the OS exactly when the customer requested activation', async () => {
    mockGetPermissionsAsync
      .mockResolvedValueOnce(permission('undetermined'))
      .mockResolvedValueOnce(permission('granted'));
    mockRequestPermissionsAsync.mockResolvedValue(permission('granted'));

    const result = await requestNotificationPermissionAndRegister();

    expect(result).toEqual({ ok: true });
    expect(mockRequestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(NotificationsApi.registerExpoPushToken).toHaveBeenCalledTimes(1);
    expect(mockSetNotificationChannelAsync.mock.invocationCallOrder[0])
      .toBeLessThan(mockRequestPermissionsAsync.mock.invocationCallOrder[0]);
  });

  it('does not request permission for a background check', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('undetermined'));

    const result = await syncNotificationActivation();

    expect(result).toEqual({ ok: false, issue: 'permission-askable' });
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('reports a denied OS prompt as needing the phone settings', async () => {
    mockGetPermissionsAsync
      .mockResolvedValueOnce(permission('undetermined'))
      .mockResolvedValueOnce(permission('denied', false));
    mockRequestPermissionsAsync.mockResolvedValue(permission('denied', false));

    const result = await requestNotificationPermissionAndRegister();

    expect(result).toEqual({ ok: false, issue: 'permission-blocked' });
    expect(NotificationsApi.registerExpoPushToken).not.toHaveBeenCalled();
  });

  it('surfaces registration failure without reporting the device active', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    (NotificationsApi.registerExpoPushToken as jest.Mock).mockRejectedValue(new Error('offline'));

    const result = await requestNotificationPermissionAndRegister();

    expect(result).toEqual({ ok: false, issue: 'registration-failed' });
    expect(useNotificationStore.getState().notificationsEnabled).toBe(false);
    expect(useNotificationStore.getState().activationIssue).toBe('registration-failed');
  });

  it('does not register again when the device is already active', async () => {
    useNotificationStore.setState({
      notificationsEnabled: true,
      expoPushToken: 'ExponentPushToken[abc]',
    });
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));

    const result = await syncNotificationActivation();

    expect(result).toEqual({ ok: true });
    expect(NotificationsApi.registerExpoPushToken).not.toHaveBeenCalled();
    expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('registers after the phone setting is changed and the state is checked again', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetNotificationChannelAsync.mockResolvedValueOnce({ id: 'default', importance: 2 });

    const first = await inspectNotificationReadiness();
    expect(first.issue).toBe('channel-off');

    mockGetNotificationChannelAsync.mockResolvedValue({ id: 'default', importance: 7 });
    const second = await syncNotificationActivation();

    expect(second).toEqual({ ok: true });
    expect(NotificationsApi.registerExpoPushToken).toHaveBeenCalledTimes(1);
  });

  it('does not require an Android channel on releases that cannot have one', async () => {
    mockPlatform.Version = 25;
    mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[abc]' });

    const result = await syncNotificationActivation();

    expect(result).toEqual({ ok: true });
    expect(mockGetNotificationChannelAsync).not.toHaveBeenCalled();
    expect(NotificationsApi.registerExpoPushToken).toHaveBeenCalledTimes(1);
  });
});
