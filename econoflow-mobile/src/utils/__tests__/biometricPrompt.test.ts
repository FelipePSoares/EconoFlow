import * as LocalAuthentication from 'expo-local-authentication';
import {
  MAX_BIOMETRIC_FAILURES,
  checkBiometricDevice,
  isBiometricPromptCancelled,
  promptBiometric,
} from '../biometricPrompt';

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(),
  isEnrolledAsync: jest.fn(),
  authenticateAsync: jest.fn(),
}));

const mockHasHardware = LocalAuthentication.hasHardwareAsync as jest.Mock;
const mockIsEnrolled = LocalAuthentication.isEnrolledAsync as jest.Mock;
const mockAuthenticate = LocalAuthentication.authenticateAsync as jest.Mock;

describe('biometricPrompt', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('checkBiometricDevice', () => {
    it('reports a usable sensor', async () => {
      mockHasHardware.mockResolvedValue(true);
      mockIsEnrolled.mockResolvedValue(true);

      await expect(checkBiometricDevice()).resolves.toEqual({
        checked: true,
        hasHardware: true,
        isEnrolled: true,
      });
    });

    it('does not ask whether anything is enrolled without hardware', async () => {
      mockHasHardware.mockResolvedValue(false);

      await expect(checkBiometricDevice()).resolves.toEqual({
        checked: true,
        hasHardware: false,
        isEnrolled: false,
      });
      expect(mockIsEnrolled).not.toHaveBeenCalled();
    });

    it('reports an unanswered check instead of no biometrics', async () => {
      mockHasHardware.mockRejectedValue(new Error('native module missing'));

      await expect(checkBiometricDevice()).resolves.toEqual({
        checked: false,
        hasHardware: false,
        isEnrolled: false,
      });
    });
  });

  describe('promptBiometric', () => {
    it('returns success when the sensor accepted the answer', async () => {
      mockAuthenticate.mockResolvedValue({ success: true });

      await expect(promptBiometric('Unlock the app', 'Cancel')).resolves.toBe('success');
      expect(mockAuthenticate).toHaveBeenCalledWith({
        promptMessage: 'Unlock the app',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });
    });

    it.each(['system_cancel', 'app_cancel', 'user_cancel', 'user_fallback'])(
      'returns cancelled for %s',
      async (error) => {
        mockAuthenticate.mockResolvedValue({ success: false, error });

        await expect(promptBiometric('Unlock the app', 'Cancel')).resolves.toBe('cancelled');
      },
    );

    it('returns lockout when the OS locked the sensor', async () => {
      mockAuthenticate.mockResolvedValue({ success: false, error: 'lockout' });

      await expect(promptBiometric('Unlock the app', 'Cancel')).resolves.toBe('lockout');
    });

    it('returns failed for a refused answer', async () => {
      mockAuthenticate.mockResolvedValue({ success: false, error: 'authentication_failed' });

      await expect(promptBiometric('Unlock the app', 'Cancel')).resolves.toBe('failed');
    });

    it('returns failed when the native module throws', async () => {
      mockAuthenticate.mockRejectedValue(new Error('native failure'));

      await expect(promptBiometric('Unlock the app', 'Cancel')).resolves.toBe('failed');
    });
  });

  describe('isBiometricPromptCancelled', () => {
    it('recognises every cancellation outcome', () => {
      expect(isBiometricPromptCancelled('system_cancel')).toBe(true);
      expect(isBiometricPromptCancelled('user_cancel')).toBe(true);
      expect(isBiometricPromptCancelled('authentication_failed')).toBe(false);
      expect(isBiometricPromptCancelled(undefined)).toBe(false);
    });
  });

  it('allows three failed attempts before the PIN takes over', () => {
    expect(MAX_BIOMETRIC_FAILURES).toBe(3);
  });
});
