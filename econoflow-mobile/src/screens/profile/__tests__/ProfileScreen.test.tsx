import React from 'react';
import { Linking } from 'react-native';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react-native';
import { ProfileScreen } from '../ProfileScreen';

/**
 * Lets a press' async work (the toggle request and the state updates it triggers) finish
 * inside `act`, so it cannot resume during the next test's render — React reports that as
 * overlapping `act()` calls and tears the tree down mid-flight.
 */
const settle = () => act(async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
});

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-native-paper', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement(Text, props, children),
  };
});

jest.mock('../../../theme/useAppTheme', () => ({
  // The security row takes its icon colour from the app theme and the guidance text takes
  // its error colour, so the mock has to provide the palette the real hook returns.
  useAppTheme: () => ({ colors: { primary: '#0f76a8', error: '#e74c3c' } }),
}));

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

const mockGetAppVersionInfo = jest.fn();
jest.mock('../../../utils/appVersion', () => ({
  getAppVersionInfo: () => mockGetAppVersionInfo(),
}));

jest.mock('../../../components/common/GlassScreen', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassScreen: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../components/common/ErrorBanner', () => {
  const React = require('react');
  const { Text, TouchableOpacity } = require('react-native');
  return {
    // Mirrors the real banner's shape closely enough to assert on visible/message
    // and to drive both actions from a test.
    ErrorBanner: ({
      visible, message, onDismiss, onRetry,
    }: {
      visible: boolean;
      message?: string;
      onDismiss: () => void;
      onRetry?: () => void;
    }) => {
      if (!visible) return null;
      return React.createElement(
        React.Fragment,
        null,
        React.createElement(Text, { testID: 'error-banner' }, message ?? 'ErrorGeneric'),
        onRetry
          ? React.createElement(TouchableOpacity, { testID: 'error-banner-retry', onPress: onRetry })
          : null,
        React.createElement(TouchableOpacity, { testID: 'error-banner-dismiss', onPress: onDismiss }),
      );
    },
  };
});

jest.mock('../../../components/common/GlassCard', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassCard: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

const mockRegisterPushNotifications = jest.fn();
const mockUnregisterPushNotifications = jest.fn();
const mockSyncPermissionState = jest.fn();
const mockOpenNotificationSettings = jest.fn();
const mockClearUnregisterFailure = jest.fn();

jest.mock('../../../hooks/usePushNotifications', () => ({
  usePushNotifications: jest.fn(() => ({
    notificationsEnabled: false,
    activationIssue: null,
    isRegistering: false,
    isUnregistering: false,
    unregisterFailed: false,
    registerPushNotifications: mockRegisterPushNotifications,
    unregisterPushNotifications: mockUnregisterPushNotifications,
    syncPermissionState: mockSyncPermissionState,
    clearUnregisterFailure: mockClearUnregisterFailure,
  })),
  openNotificationSettings: (...args: unknown[]) => mockOpenNotificationSettings(...args),
}));

jest.mock('../../../store/notificationStore', () => {
  const setActivationIssue = jest.fn();
  const state = {
    activationIssue: null as string | null,
    setActivationIssue,
  };
  const useNotificationStore = jest.fn((selector?: (s: typeof state) => unknown) =>
    selector ? selector(state) : state,
  );
  (useNotificationStore as unknown as { getState: () => typeof state }).getState = () => state;
  return { useNotificationStore };
});

const mockNotificationHook = (overrides: Record<string, unknown> = {}) => {
  const { usePushNotifications } = jest.requireMock('../../../hooks/usePushNotifications');
  usePushNotifications.mockReturnValue({
    notificationsEnabled: false,
    activationIssue: null,
    isRegistering: false,
    isUnregistering: false,
    unregisterFailed: false,
    registerPushNotifications: mockRegisterPushNotifications,
    unregisterPushNotifications: mockUnregisterPushNotifications,
    syncPermissionState: mockSyncPermissionState,
    clearUnregisterFailure: mockClearUnregisterFailure,
    ...overrides,
  });
};

afterEach(() => {
  mockNotificationHook();
});

const mockClearAuth = jest.fn();
const mockClearProject = jest.fn();
const mockQueryClientClear = jest.fn();
const mockClearPin = jest.fn();
const mockResetLock = jest.fn();

jest.mock('../../../store/authStore', () => ({
  useAuthStore: jest.fn(() => ({
    user: {
      id: 'u1',
      email: 'alice@example.com',
      firstName: 'Alice',
      lastName: 'Smith',
      fullName: 'Alice Smith',
      enabled: true,
      isFirstLogin: false,
      emailConfirmed: true,
      twoFactorEnabled: false,
      defaultProjectId: null,
      notificationChannels: [],
      languageCode: 'en',
      isBetaTester: false,
    },
    clearAuth: mockClearAuth,
  })),
}));

const mockClearBiometric = jest.fn();
jest.mock('../../../store/biometricStore', () => ({
  useBiometricStore: jest.fn(() => ({
    biometricEnabled: false,
    clearBiometric: mockClearBiometric,
  })),
}));


jest.mock('../../../hooks/useBiometricToggle', () => ({
  useBiometricToggle: jest.fn(() => ({
    isHydrated: true,
    isPending: false,
    enabled: true,
    setBiometricEnabled: jest.fn().mockResolvedValue({ ok: true }),
  })),
}));

let mockHasPin = false;
jest.mock('../../../store/pinStore', () => ({
  usePinStore: jest.fn((selector?: (s: { hasPin: boolean; clearPin: typeof mockClearPin }) => unknown) => {
    const state = { hasPin: mockHasPin, clearPin: mockClearPin };
    return selector ? selector(state) : state;
  }),
}));

jest.mock('../../../store/lockStore', () => ({
  useLockStore: jest.fn((selector?: (s: { reset: typeof mockResetLock }) => unknown) => {
    const state = { reset: mockResetLock };
    return selector ? selector(state) : state;
  }),
}));

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(() => ({
    selectedProject: null,
    clearProject: mockClearProject,
  })),
}));

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: jest.fn(() => ({ clear: mockQueryClientClear })),
}));

const mockRootNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: jest.fn(() => ({ navigate: mockRootNavigate })),
  };
});

const mockNavigate = jest.fn();

const mockNavigation = {
  navigate: mockNavigate,
} as unknown as React.ComponentProps<typeof ProfileScreen>['navigation'];

const mockRoute = {} as unknown as React.ComponentProps<typeof ProfileScreen>['route'];

/**
 * Every test starts from the app's steady state: the persisted value is known and the row
 * accepts taps. Tests that need another state point their mock at it themselves.
 */
afterEach(settle);

/**
 * Presses inside \ct\ and lets everything the press started finish before returning.
 *
 * \ireEvent.press\ wraps the press in its own \ct\, and the async work it kicks off then
 * overlaps the next \ct\ � React reports that and unmounts the tree, which made every later
 * test fail. Pressing from inside one \ct\ keeps the whole interaction in a single scope.
 */
const pressAndSettle = async (element: Parameters<typeof fireEvent.press>[0]) => {
  await act(async () => {
    fireEvent(element, 'press');
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

beforeEach(() => {
  mockHasPin = false;
  mockRootNavigate.mockReset();
  mockGetAppVersionInfo.mockReturnValue({ version: '1.0.0', build: '2' });
  const { useBiometricStore } = jest.requireMock('../../../store/biometricStore');
  useBiometricStore.mockReturnValue({ biometricEnabled: false, clearBiometric: mockClearBiometric });
  const { useBiometricToggle } = jest.requireMock('../../../hooks/useBiometricToggle');
  useBiometricToggle.mockReturnValue({
    isHydrated: true,
    isPending: false,
    enabled: true,
    setBiometricEnabled: jest.fn().mockResolvedValue({ ok: true }),
  });
});

describe('ProfileScreen – installed version', () => {
  it('shows the native app version and build', async () => {
    mockGetAppVersionInfo.mockReturnValue({ version: '1.0.0', build: '2' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('app-version')).toHaveTextContent(
      'VersionLabel 1.0.0 (BuildLabel 2)',
    );
  });

  it('does not show a hard-coded version when the binary reports none', async () => {
    mockGetAppVersionInfo.mockReturnValue({ version: null, build: null });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('app-version')).toBeNull();
  });
});

describe('ProfileScreen – sign out', () => {
  beforeEach(() => {
    mockClearAuth.mockReset();
    mockClearProject.mockReset();
    mockQueryClientClear.mockReset();
    mockClearPin.mockReset();
    mockResetLock.mockReset();
    mockClearBiometric.mockReset();
    mockNavigate.mockReset();
    mockRegisterPushNotifications.mockReset();
    mockUnregisterPushNotifications.mockReset();
  });

  it('calls clearAuth when the sign-out button is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByText('ButtonSignOut'));
    await waitFor(() => {
      expect(mockClearAuth).toHaveBeenCalledTimes(1);
    });
  });

  it('calls clearProject when the sign-out button is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByText('ButtonSignOut'));
    await waitFor(() => {
      expect(mockClearProject).toHaveBeenCalledTimes(1);
    });
  });

  it('clears the React Query cache when the sign-out button is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByText('ButtonSignOut'));
    await waitFor(() => {
      expect(mockQueryClientClear).toHaveBeenCalledTimes(1);
    });
  });

  it('calls unregisterPushNotifications when the sign-out button is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByText('ButtonSignOut'));
    await waitFor(() => {
      expect(mockUnregisterPushNotifications).toHaveBeenCalledTimes(1);
    });
  });

  it('calls clearPin and resetLock when the sign-out button is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByText('ButtonSignOut'));
    await waitFor(() => {
      expect(mockClearPin).toHaveBeenCalledTimes(1);
      expect(mockResetLock).toHaveBeenCalledTimes(1);
    });
  });

  // #1052: the biometric setting belongs to the signed-in person. Left behind, the next
  // sign-in is unlocked by the fingerprint dialog instead of asking for a PIN.
  it('clears the biometric setting on sign out', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByText('ButtonSignOut'));
    await waitFor(() => {
      expect(mockClearBiometric).toHaveBeenCalledTimes(1);
    });
  });
});

describe('ProfileScreen – row navigation', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
  });

  it('navigates to EditName when the edit-name row is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-EditName'));
    expect(mockNavigate).toHaveBeenCalledWith('EditName');
  });

  it('navigates to ChangePassword when the change-password row is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-ChangePassword'));
    expect(mockNavigate).toHaveBeenCalledWith('ChangePassword');
  });

  it('navigates to ChangeEmail when the change-email row is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-ChangeEmail'));
    expect(mockNavigate).toHaveBeenCalledWith('ChangeEmail');
  });

  it('navigates to LanguagePicker when the language row is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-LanguagePicker'));
    expect(mockNavigate).toHaveBeenCalledWith('LanguagePicker');
  });

  it('navigates to TwoFactorSetup when the Authenticator App row is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-AuthenticatorApp'));
    expect(mockNavigate).toHaveBeenCalledWith('TwoFactorSetup');
  });
});

describe('ProfileScreen – push notifications toggle', () => {
  beforeEach(() => {
    mockRegisterPushNotifications.mockReset();
    mockUnregisterPushNotifications.mockReset();
    mockOpenNotificationSettings.mockReset();
  });

  it('renders the push notifications toggle row', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    expect(screen.getByTestId('row-PushNotifications')).toBeTruthy();
  });

  it('runs the shared activation flow when turned on', async () => {
    mockNotificationHook({ activationIssue: 'permission-askable' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-PushNotifications'));
    expect(mockRegisterPushNotifications).toHaveBeenCalledTimes(1);
  });

  it('opens the phone settings instead of registering when a channel blocks delivery', async () => {
    mockNotificationHook({ activationIssue: 'channel-off' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-PushNotifications'));

    expect(mockOpenNotificationSettings).toHaveBeenCalledTimes(1);
    expect(mockRegisterPushNotifications).not.toHaveBeenCalled();
  });

  it('calls unregisterPushNotifications when toggled off', async () => {
    mockNotificationHook({ notificationsEnabled: true });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-PushNotifications'));
    expect(mockUnregisterPushNotifications).toHaveBeenCalled();
  });
});

describe('ProfileScreen – push notifications loading state', () => {
  beforeEach(() => {
    mockRegisterPushNotifications.mockReset();
    mockUnregisterPushNotifications.mockReset();
  });

  const mockHook = (overrides: Record<string, unknown>) => {
    mockNotificationHook(overrides);
  };

  it('shows a spinner while notifications are being enabled (#1054)', async () => {
    mockHook({ isRegistering: true });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('row-PushNotifications-spinner')).toBeTruthy();
  });

  it('shows a spinner while notifications are being disabled (#1054)', async () => {
    mockHook({ notificationsEnabled: true, isUnregistering: true });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('row-PushNotifications-spinner')).toBeTruthy();
  });

  it('does not show a spinner when no notification request is in flight', async () => {
    mockHook({});

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('row-PushNotifications-spinner')).toBeNull();
  });

  it('marks the row busy for screen readers while a request is in flight', async () => {
    mockHook({ isRegistering: true });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('row-PushNotifications').props.accessibilityState).toEqual(
      expect.objectContaining({ busy: true, disabled: true }),
    );
  });

  it('ignores presses on the row while unregistering (#1054)', async () => {
    mockHook({ notificationsEnabled: true, isUnregistering: true });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-PushNotifications'));

    expect(mockUnregisterPushNotifications).not.toHaveBeenCalled();
    expect(mockRegisterPushNotifications).not.toHaveBeenCalled();
  });
});

describe('ProfileScreen – push notifications error banner (#1056)', () => {
  beforeEach(() => {
    mockRegisterPushNotifications.mockReset();
    mockUnregisterPushNotifications.mockReset();
    mockClearUnregisterFailure.mockReset();
  });

  it('shows a retry-later message for a technical failure', async () => {
    mockNotificationHook({ activationIssue: 'registration-failed' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('error-banner')).toHaveTextContent('NotificationsEnableFailedMessage');
  });

  it('explains that push is unavailable in Expo Go on Android', async () => {
    mockNotificationHook({ activationIssue: 'unavailable' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('error-banner')).toHaveTextContent('NotificationsUnavailableExpoGoMessage');
  });

  it('says a physical device is required when running on a simulator', async () => {
    mockNotificationHook({ activationIssue: 'device' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('error-banner')).toHaveTextContent('NotificationsRequirePhysicalDeviceMessage');
  });

  it('does not render the banner when there is no error', async () => {
    mockNotificationHook({});

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('re-runs the activation when the retry action is pressed', async () => {
    mockNotificationHook({ activationIssue: 'registration-failed' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('error-banner-retry'));

    expect(mockRegisterPushNotifications).toHaveBeenCalledTimes(1);
  });

  it('shows a retry action when the phone state could not be checked', async () => {
    mockNotificationHook({ activationIssue: 'query-failed' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('error-banner')).toHaveTextContent(
      'NotificationsActivationCheckFailedGuidance',
    );
    expect(screen.getByTestId('error-banner-retry')).toBeTruthy();
  });

  it('clears the dismissal state when the error banner is dismissed', async () => {
    mockNotificationHook({ activationIssue: 'registration-failed' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('error-banner-dismiss'));

    expect(mockClearUnregisterFailure).toHaveBeenCalledTimes(1);
  });

  it('shows a distinct message when disabling notifications fails', async () => {
    mockNotificationHook({ notificationsEnabled: true, unregisterFailed: true });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByText('NotificationsDisableFailedMessage')).toBeTruthy();
    expect(screen.queryByTestId('error-banner-retry')).toBeNull();
  });

  it('does not call a declined permission an error or point at the settings twice', async () => {
    mockNotificationHook({ activationIssue: 'permission-blocked' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(screen.getByTestId('notifications-permission-guidance')).toBeTruthy();
  });
});

describe('ProfileScreen – notifications permission sync (#1053)', () => {
  beforeEach(() => {
    mockRegisterPushNotifications.mockReset();
    mockUnregisterPushNotifications.mockReset();
    mockSyncPermissionState.mockReset();
    mockSyncPermissionState.mockResolvedValue(undefined);
    mockOpenNotificationSettings.mockReset();
    mockNotificationHook();
  });

  it('re-reads the OS permission when the screen mounts', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(mockSyncPermissionState).toHaveBeenCalledTimes(1);
  });

  it('shows the settings guidance when the app notification permission is off', async () => {
    mockNotificationHook({ activationIssue: 'permission-blocked' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('notifications-permission-guidance'))
      .toHaveTextContent(/NotificationsPermissionBlockedGuidance/);
  });

  it('names the Android channel when the app permission is on but the channel is off', async () => {
    mockNotificationHook({ activationIssue: 'channel-off' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('notifications-permission-guidance')).toHaveTextContent(
      /NotificationsActivationChannelGuidance/,
    );
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('names the iOS alert toggle when alerts are off', async () => {
    mockNotificationHook({ activationIssue: 'alerts-off' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('notifications-permission-guidance')).toHaveTextContent(
      /NotificationsActivationAlertsGuidance/,
    );
  });

  it('opens the system settings from the guidance', async () => {
    mockNotificationHook({ activationIssue: 'permission-blocked' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('notifications-open-settings'));

    expect(mockOpenNotificationSettings).toHaveBeenCalledTimes(1);
  });

  it('hides the guidance while the permission can still be requested in-app', async () => {
    mockNotificationHook({ activationIssue: 'permission-askable' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('notifications-permission-guidance')).toBeNull();
  });

  it('hides the guidance once the permission is granted', async () => {
    mockNotificationHook({ notificationsEnabled: true });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('notifications-permission-guidance')).toBeNull();
  });

  it('does not show the guidance for a registration failure', async () => {
    mockNotificationHook({ activationIssue: 'registration-failed' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('notifications-permission-guidance')).toBeNull();
  });
});

describe('ProfileScreen – biometric toggle', () => {
  const mockSetBiometricEnabled = jest.fn();

  /** Points the store mock at the given persisted value. */
  const mockBiometricStore = (biometricEnabled: boolean) => {
    const { useBiometricStore } = jest.requireMock('../../../store/biometricStore');
    useBiometricStore.mockReturnValue({ biometricEnabled, clearBiometric: mockClearBiometric });
  };

  /** Points the hook mock at the given hydration/pending state. */
  const mockBiometricToggle = (overrides: Record<string, unknown> = {}) => {
    const { useBiometricToggle } = jest.requireMock('../../../hooks/useBiometricToggle');
    useBiometricToggle.mockReturnValue({
      isHydrated: true,
      isPending: false,
      enabled: true,
      setBiometricEnabled: mockSetBiometricEnabled,
      ...overrides,
    });
  };

  beforeEach(() => {
    mockSetBiometricEnabled.mockReset();
    mockSetBiometricEnabled.mockResolvedValue({ ok: true });
    mockBiometricStore(false);
    mockBiometricToggle();
  });

  it('renders the biometric toggle row', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    expect(screen.getByTestId('row-BiometricAuth')).toBeTruthy();
  });

  it('enables biometrics with a single tap on the row (#1052)', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));

    // Exactly once: the switch and the row report the same touch, and the row collapses
    // the pair instead of toggling twice.
    expect(mockSetBiometricEnabled).toHaveBeenCalledTimes(1);
    expect(mockSetBiometricEnabled).toHaveBeenCalledWith(true);
  });

  it('enables biometrics from a tap on the label, not just the switch (#1052)', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    await pressAndSettle(screen.getByText('BiometricAuthLabel'));

    expect(mockSetBiometricEnabled).toHaveBeenCalledTimes(1);
    expect(mockSetBiometricEnabled).toHaveBeenCalledWith(true);
  });

  it('toggles off with a single tap when biometrics are on', async () => {
    mockBiometricStore(true);

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));

    expect(mockSetBiometricEnabled).toHaveBeenCalledTimes(1);
    expect(mockSetBiometricEnabled).toHaveBeenCalledWith(false);
  });

  it('flips the switch after a successful enable so the tap visibly takes effect', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    expect(screen.getByTestId('row-BiometricAuth-switch').props.value).toBe(false);

    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));

    expect(screen.getByTestId('row-BiometricAuth-switch').props.value).toBe(true);
  });

  it('leaves the switch off when the device cannot enable biometrics (#1052)', async () => {
    // The hook refuses the request, so the store keeps reporting OFF. The row showed the
    // new value when the tap arrived and must take it back, or it would read ON over a
    // setting that is still off.
    mockSetBiometricEnabled.mockResolvedValue({ ok: false, reason: 'not-enrolled' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));

    expect(screen.getByTestId('error-banner')).toHaveTextContent('BiometricErrorNotEnrolled');
    expect(screen.getByTestId('row-BiometricAuth-switch').props.value).toBe(false);
  });

  it('explains a device without biometric hardware', async () => {
    mockSetBiometricEnabled.mockResolvedValue({ ok: false, reason: 'hardware' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));

    expect(screen.getByTestId('error-banner')).toHaveTextContent('BiometricNotAvailable');
  });

  it('explains an unexpected biometric failure', async () => {
    mockSetBiometricEnabled.mockResolvedValue({ ok: false, reason: 'unknown' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));

    expect(screen.getByTestId('error-banner')).toHaveTextContent('BiometricEnableFailed');
  });

  it('clears the biometric error when the banner is dismissed', async () => {
    mockSetBiometricEnabled.mockResolvedValue({ ok: false, reason: 'not-enrolled' });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));
    expect(screen.getByTestId('error-banner')).toBeTruthy();

    await pressAndSettle(screen.getByTestId('error-banner-dismiss'));

    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('gives up the tap that lands before the store has hydrated (#1052)', async () => {
    mockBiometricToggle({ isHydrated: false, enabled: false });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('row-BiometricAuth').props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );

    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));

    // Applied over an unhydrated value, this is exactly the tap the replayed state used
    // to undo, so it is dropped and the row is told it is disabled.
    expect(mockSetBiometricEnabled).not.toHaveBeenCalled();
  });

  it('toggles once when the switch itself is pressed (#1052)', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    await act(async () => {
      fireEvent(screen.getByTestId('row-BiometricAuth-switch'), 'valueChange', true);
    });
    await settle();

    expect(mockSetBiometricEnabled).toHaveBeenCalledTimes(1);
    expect(mockSetBiometricEnabled).toHaveBeenCalledWith(true);
  });

  it('does not double-toggle when the switch and the row both report a touch (#1052)', async () => {
    // One real touch on the switch reaches the row twice: the Switch's own onValueChange
    // and the Pressable's onPress. Toggling for both would flip the setting twice, and a
    // double toggle looks exactly like "nothing happened".
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    await act(async () => {
      fireEvent(screen.getByTestId('row-BiometricAuth-switch'), 'valueChange', true);
      fireEvent.press(screen.getByTestId('row-BiometricAuth'));
      await Promise.resolve();
    });
    await settle();

    expect(mockSetBiometricEnabled).toHaveBeenCalledTimes(1);
    expect(mockSetBiometricEnabled).toHaveBeenCalledWith(true);
  });

  it('shows a spinner and refuses taps while an enable is in flight', async () => {
    mockBiometricToggle({ isPending: true, enabled: false });

    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('row-BiometricAuth-spinner')).toBeTruthy();
    await pressAndSettle(screen.getByTestId('row-BiometricAuth'));
    expect(mockSetBiometricEnabled).not.toHaveBeenCalled();
  });
});

describe('ProfileScreen – biometric accessibility', () => {
  it('exposes the biometric row as a switch for screen readers', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.getByTestId('row-BiometricAuth').props.accessibilityRole).toBe('switch');
  });
});

describe('ProfileScreen – PIN settings', () => {
  it('renders the change PIN row', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    expect(screen.getByTestId('row-ChangePin')).toBeTruthy();
  });

  // #896: changing the PIN went straight to create/confirm and overwrote the old PIN
  // without proving the customer knew it.
  it('asks for the current PIN when a PIN is already set', async () => {
    mockHasPin = true;
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    fireEvent.press(screen.getByTestId('row-ChangePin'));

    expect(mockRootNavigate).toHaveBeenCalledWith('PinSetup', { requireCurrentPin: true });
  });

  it('goes straight to PIN creation when no PIN is set yet', async () => {
    mockHasPin = false;
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);

    fireEvent.press(screen.getByTestId('row-ChangePin'));

    expect(mockRootNavigate).toHaveBeenCalledWith('PinSetup', { requireCurrentPin: false });
  });
});

describe('ProfileScreen – the scroll view', () => {
  // THE SCROLL CONTAINER IS PART OF THE TEST CONTRACT.
  //
  // `sign-out` is the last child of this screen's `ScrollView`, so it sits below the fold.
  // Detox's `toBeVisible` wants 75% of a view on screen, so it never matched the button —
  // however long the wait — and the `e2e/` sign-out specs timed out on the Profile screen
  // scrolled to the top. A swipe needs the scroll view itself as its target, so the container
  // carries an id the suite can drive (`e2e/support/cells.js` → `scrollTo('profile-scroll',
  // 'sign-out')`).
  it('gives the scroll container an id so the suite can scroll to sign-out', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    expect(screen.getByTestId('profile-scroll')).toBeTruthy();
  });

  it('renders sign out inside that scroll container', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    const scroll = screen.getByTestId('profile-scroll');
    expect(within(scroll).getByTestId('sign-out')).toBeTruthy();
  });
});

describe('ProfileScreen – security and support', () => {
  const securityPageUrl = 'https://econoflow.pt/security';
  let openUrlSpy: jest.SpyInstance;

  beforeEach(() => {
    openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  });

  afterEach(() => {
    openUrlSpy.mockRestore();
  });

  it('renders the security and support row', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    expect(screen.getByTestId('row-SecurityAndSupport')).toBeTruthy();
  });

  it('opens the published security page when the row is pressed', async () => {
    await render(<ProfileScreen navigation={mockNavigation} route={mockRoute} />);
    fireEvent.press(screen.getByTestId('row-SecurityAndSupport'));
    expect(openUrlSpy).toHaveBeenCalledTimes(1);
    expect(openUrlSpy).toHaveBeenCalledWith(securityPageUrl);
  });
});



