import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { NotificationActivationGate } from '../NotificationActivationGate';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('../../../components/common/ErrorBanner', () => {
  const React = require('react');
  const { Text, TouchableOpacity } = require('react-native');
  return {
    ErrorBanner: ({
      visible, message, onRetry,
    }: {
      visible: boolean;
      message?: string;
      onRetry?: () => void;
    }) => {
      if (!visible) return null;
      return React.createElement(
        React.Fragment,
        null,
        React.createElement(Text, { testID: 'error-banner' }, message),
        onRetry
          ? React.createElement(TouchableOpacity, {
            testID: 'error-banner-retry',
            onPress: onRetry,
          })
          : null,
      );
    },
  };
});

jest.mock('../../auth/AuroraPrimaryButton', () => {
  const React = require('react');
  const { TouchableOpacity, Text } = require('react-native');
  return {
    AuroraPrimaryButton: ({ label, onPress, testID }: {
      label: string;
      onPress: () => void;
      testID?: string;
    }) => React.createElement(
      TouchableOpacity,
      { onPress, testID: testID ?? label },
      React.createElement(Text, null, label),
    ),
  };
});

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: {
      primary: '#0f76a8',
      surface: '#ffffff',
      background: '#ffffff',
      onSurfaceVariant: '#666',
      error: '#b00020',
    },
  }),
}));

const mockOpenNotificationSettings = jest.fn();
jest.mock('../../../hooks/usePushNotifications', () => ({
  openNotificationSettings: (...args: unknown[]) => mockOpenNotificationSettings(...args),
}));

const mockGate = {
  visible: true,
  checking: false,
  working: false,
  issue: 'permission-askable' as string | null,
  activate: jest.fn(),
  retry: jest.fn(),
  skip: jest.fn(),
};

jest.mock('../../../hooks/useNotificationActivationGate', () => ({
  useNotificationActivationGate: () => mockGate,
}));

describe('NotificationActivationGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGate.visible = true;
    mockGate.checking = false;
    mockGate.working = false;
    mockGate.issue = 'permission-askable';
  });

  it('explains the benefit before the OS permission can be requested', async () => {
    await render(<NotificationActivationGate />);

    expect(screen.getByTestId('notification-activation-gate')).toBeTruthy();
    expect(screen.getByText('NotificationsPermissionRationaleTitle')).toBeTruthy();
    expect(screen.queryByText('NotificationsPermissionBlockedTitle')).toBeNull();
  });

  it('does not show a notification dialog itself on mount', async () => {
    await render(<NotificationActivationGate />);

    expect(mockGate.activate).not.toHaveBeenCalled();
    expect(mockOpenNotificationSettings).not.toHaveBeenCalled();
  });

  it('runs the activation flow from its primary action', async () => {
    await render(<NotificationActivationGate />);
    fireEvent.press(screen.getByTestId('NotificationsActivationAllow'));

    expect(mockGate.activate).toHaveBeenCalledTimes(1);
  });

  it('shows the Android channel cause and opens the phone settings', async () => {
    mockGate.issue = 'channel-off';

    await render(<NotificationActivationGate />);

    expect(screen.getByText('NotificationsActivationChannelGuidance')).toBeTruthy();
    fireEvent.press(screen.getByTestId('NotificationsActivationOpenSettings'));
    expect(mockOpenNotificationSettings).toHaveBeenCalledTimes(1);
  });

  it('shows the iOS alert cause instead of a generic permission message', async () => {
    mockGate.issue = 'alerts-off';

    await render(<NotificationActivationGate />);

    expect(screen.getByText('NotificationsActivationAlertsGuidance')).toBeTruthy();
  });

  it('offers retry only for a check or registration failure', async () => {
    mockGate.issue = 'registration-failed';

    await render(<NotificationActivationGate />);

    fireEvent.press(screen.getByTestId('error-banner-retry'));
    expect(mockGate.retry).toHaveBeenCalledTimes(1);
  });

  it('lets the customer continue without notifications for this session', async () => {
    await render(<NotificationActivationGate />);
    fireEvent.press(screen.getByTestId('NotificationsActivationSkip'));

    expect(mockGate.skip).toHaveBeenCalledTimes(1);
  });

  it('renders a blocking surface while the state is being checked', async () => {
    mockGate.checking = true;
    mockGate.issue = null;

    await render(<NotificationActivationGate />);

    expect(screen.getByTestId('notification-activation-checking')).toBeTruthy();
    expect(screen.queryByTestId('NotificationsActivationSkip')).toBeNull();
  });

  it('hides itself as soon as the gate is passed', async () => {
    mockGate.visible = false;

    await render(<NotificationActivationGate />);

    expect(screen.queryByTestId('notification-activation-gate')).toBeNull();
  });

  it('covers the app without taking height from the tab navigator', async () => {
    await render(<NotificationActivationGate />);

    const { StyleSheet } = jest.requireActual('react-native');
    const style = StyleSheet.flatten(
      screen.getByTestId('notification-activation-gate').props.style,
    );

    expect(style.position).toBe('absolute');
    expect(style.flex).toBeUndefined();
    expect(style.flexGrow).toBeUndefined();
  });
});
