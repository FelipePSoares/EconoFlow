import * as LocalAuthentication from 'expo-local-authentication';

/**
 * How many times the sensor may fail before the app stops asking and leaves the PIN as the
 * only way in (#1052).
 */
export const MAX_BIOMETRIC_FAILURES = 3;

/**
 * Outcomes of `authenticateAsync` that end the prompt without the customer answering it.
 *
 * The sensor was never read, so nothing was proved against the customer: the app keeps the
 * lock (it is what dismissed the prompt) and asks again when it is back in front. A real
 * refusal (`authentication_failed`, `lockout`) still counts, and enough of them hand the
 * lock to the keypad.
 */
const COMPLETED_WITHOUT_ANSWER: ReadonlySet<string> = new Set([
  'system_cancel',
  'app_cancel',
  'user_cancel',
  'user_fallback',
]);

export const isBiometricPromptCancelled = (error?: string): boolean =>
  COMPLETED_WITHOUT_ANSWER.has(error ?? '');

export interface BiometricDeviceCheck {
  /** Whether the native module answered at all. */
  checked: boolean;
  hasHardware: boolean;
  isEnrolled: boolean;
}

/**
 * Asks the device whether the sensor can be used. A native module that cannot answer is
 * reported as `checked: false`, never as "no biometrics": calling it that is final for the
 * caller, and the next unlock then went to the keypad even though the sensor was there
 * (#1116).
 */
export const checkBiometricDevice = async (): Promise<BiometricDeviceCheck> => {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = hasHardware && await LocalAuthentication.isEnrolledAsync();
    return { checked: true, hasHardware, isEnrolled };
  } catch {
    return { checked: false, hasHardware: false, isEnrolled: false };
  }
};

export type BiometricPromptOutcome = 'success' | 'cancelled' | 'lockout' | 'failed';

/**
 * One OS biometric prompt. Never throws: a native module that refuses to answer is a
 * failure, and the caller decides what a failure costs.
 */
export const promptBiometric = async (
  promptMessage: string,
  cancelLabel: string,
): Promise<BiometricPromptOutcome> => {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel,
      disableDeviceFallback: false,
    });
    if (result.success) return 'success';
    if (isBiometricPromptCancelled(result.error)) return 'cancelled';
    return result.error === 'lockout' ? 'lockout' : 'failed';
  } catch {
    return 'failed';
  }
};
