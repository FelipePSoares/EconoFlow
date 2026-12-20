import React from 'react';
import { render, screen, act, waitFor } from '@testing-library/react-native';
import { LockOverlay } from '../LockOverlay';
import { useAuthStore } from '../../../store/authStore';
import { useBiometricStore } from '../../../store/biometricStore';
import { usePinStore } from '../../../store/pinStore';
import { setSessionRoute, setSessionRunning } from '../../../navigation/sessionRoute';

/**
 * The prompt ownership rule is exercised in its own file: moving the session route while the
 * overlay is mounted is a global store change, and the test renderer must not carry it into
 * the next case. One case drives the whole transition instead.
 */

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: { primary: '#0f76a8', onSurface: '#0d2137', outline: '#ccc' },
  }),
}));

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('expo-linear-gradient', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children }: { children: React.ReactNode }) =>
      ReactLocal.createElement(View, null, children),
  };
});

jest.mock('../../common/GlassCard', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  return {
    GlassCard: ({ children, ...props }: { children: React.ReactNode }) =>
      ReactLocal.createElement(View, props, children),
  };
});

jest.mock('../../common/GlassScreen', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  return {
    GlassScreen: ({ children }: { children: React.ReactNode }) =>
      ReactLocal.createElement(View, null, children),
  };
});

jest.mock('react-native-paper', () => {
  const ReactLocal = require('react');
  const { Text } = require('react-native');
  return {
    Text: ({ children, ...props }: Record<string, unknown>) =>
      ReactLocal.createElement(Text, props, children),
  };
});

jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

const mockAuthenticateAsync = jest.fn();
const mockHasHardwareAsync = jest.fn();
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: (...args: unknown[]) => mockHasHardwareAsync(...args),
  isEnrolledAsync: jest.fn().mockResolvedValue(true),
  authenticateAsync: (...args: unknown[]) => mockAuthenticateAsync(...args),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_algorithm: string, value: string) => `hash:${value}`),
}));

const mockSetUnlocked = jest.fn();
jest.mock('../../../store/lockStore', () => ({
  useLockStore: (selector?: (s: Record<string, unknown>) => unknown) => {
    const state = { setUnlocked: mockSetUnlocked };
    return selector ? selector(state) : state;
  },
}));

describe('LockOverlay prompt ownership', () => {
  it('does not prompt while the gate owns the unlock, and drops an attempt the route takes over', async () => {
    jest.clearAllMocks();
    mockAuthenticateAsync.mockResolvedValue({ success: true });
    mockHasHardwareAsync.mockResolvedValue(true);
    useAuthStore.setState({
      accessToken: 'at',
      refreshToken: 'rt',
      user: { id: 'user-a', firstName: 'A' } as never,
      isAuthenticated: true,
    });
    useBiometricStore.setState({ biometricEnabled: true, hydrated: true });
    usePinStore.setState({ pinHash: 'hash:1234', hasPin: true, pinLength: 4 });
    setSessionRunning(true);
    setSessionRoute('BiometricGate');

    const view = await render(<LockOverlay />);

    // The gate owns the initial unlock: the overlay must not even try to open a prompt.
    await act(async () => {
      await new Promise((resolve) => { setTimeout(resolve, 10); });
    });
    expect(mockAuthenticateAsync).not.toHaveBeenCalled();

    // The session opens on Main and the overlay starts an attempt. Hold the hardware check so
    // the route can move back to the gate while that attempt is genuinely in flight.
    let resolveHardware: (value: boolean) => void = () => {};
    mockHasHardwareAsync.mockReturnValueOnce(
      new Promise<boolean>((resolve) => { resolveHardware = resolve; }),
    );
    act(() => {
      setSessionRoute('MonthlyOverview');
    });
    await waitFor(() => expect(mockHasHardwareAsync).toHaveBeenCalled());

    act(() => {
      setSessionRoute('BiometricGate');
    });
    resolveHardware(true);
    await act(async () => {});
    expect(mockAuthenticateAsync).not.toHaveBeenCalled();

    // Back on Main, with a real device answer, the overlay asks once more.
    mockHasHardwareAsync.mockResolvedValue(true);
    act(() => {
      setSessionRoute('MonthlyOverview');
    });
    await waitFor(() => expect(mockAuthenticateAsync).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('lock-overlay')).toBeTruthy();

    await act(async () => {});
    await view.unmount();
  });
});
