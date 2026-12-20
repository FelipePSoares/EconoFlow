import React, { useState, useCallback, useRef } from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { SessionParamList } from '../../navigation/SessionNavigator';
import { PIN_LENGTH_MAX, PIN_LENGTH_MIN, usePinStore } from '../../store/pinStore';
import { useBiometricUnlock } from '../../hooks/useBiometricUnlock';
import { useSessionEntry } from '../../navigation/useSessionEntry';
import { useAuthStore } from '../../store/authStore';
import { useBiometricStore } from '../../store/biometricStore';
import { GlassScreen } from '../../components/common/GlassScreen';
import { GlassCard } from '../../components/common/GlassCard';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { PinDots, PinKeypad } from '../../components/auth/PinKeypad';
import { useAuroraSkin } from '../../theme/useAuroraSkin';

type Props = NativeStackScreenProps<SessionParamList, 'PinEntry'>;

const MAX_ATTEMPTS = 5;

export const PinEntryScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { verifyPin, clearPin, pinLength } = usePinStore();
  const { clearAuth } = useAuthStore();
  const { clearBiometric, biometricEnabled } = useBiometricStore();
  const { needsOnboarding } = useAuthStore();
  const [display, setDisplay] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [entryError, setEntryError] = useState(false);
  const [entering, setEntering] = useState(false);
  const bufRef = useRef('');
  const verifyingRef = useRef(false);
  // How many wrong PINs this mount has seen. A ref, not state: nothing renders the count
  // itself (the message inside `error` is the one rendering of it), so a re-render per
  // attempt would only be a way to show the same sentence twice.
  const attemptsRef = useRef(0);

  const handleEntryFailure = useCallback(() => {
    setEntering(false);
    setEntryError(true);
  }, []);
  const { enter } = useSessionEntry(navigation, handleEntryFailure);

  const enterApp = useCallback(() => {
    setEntryError(false);
    setEntering(true);
    enter(needsOnboarding ? 'Onboarding' : 'Main');
  }, [enter, needsOnboarding]);

  /**
   * The shared sensor prompt. It is **not** automatic here: this screen is already the
   * fallback, and prompting over the keypad would ask for both at once (#1052). The user
   * taps the fingerprint button to go back to the sensor.
   */
  const unlock = useBiometricUnlock(enterApp, { autoPrompt: false });

  const handleForgotPin = useCallback(() => {
    // Clearing the auth state is enough: `AppGate` swaps to the auth tree on its own.
    clearBiometric();
    clearPin();
    clearAuth();
  }, [clearBiometric, clearPin, clearAuth]);

  const handleDigit = useCallback(async (digit: string) => {
    if (verifyingRef.current) return;
    setError(null);
    bufRef.current += digit;
    // Never keep more digits than the longest PIN; a dangling extra one would then be
    // part of the next attempt.
    if (bufRef.current.length > PIN_LENGTH_MAX) {
      bufRef.current = bufRef.current.slice(0, PIN_LENGTH_MAX);
    }
    setDisplay(bufRef.current);
    // Verify as soon as the stored number of digits is typed (#1052) — a 4-digit PIN must
    // not wait for six. A PIN saved before its length was recorded has no target, so the
    // hash decides: a match continues at once, a miss keeps accepting digits up to 6.
    const knownLength = typeof pinLength === 'number';
    const reachedTarget = knownLength
      ? bufRef.current.length === pinLength
      : bufRef.current.length >= PIN_LENGTH_MIN;
    if (!reachedTarget) return;

    verifyingRef.current = true;
    const input = bufRef.current;
    const ok = await verifyPin(input);
    verifyingRef.current = false;

    if (ok) {
      bufRef.current = '';
      setDisplay('');
      enterApp();
      return;
    }

    if (!knownLength && input.length < PIN_LENGTH_MAX) {
      // Four or five digits that do not match prove nothing when the PIN may be longer:
      // keep the digits and wait for more instead of spending one of the five attempts.
      return;
    }

    attemptsRef.current += 1;
    if (attemptsRef.current >= MAX_ATTEMPTS) {
      setError(t('PinMaxAttempts'));
      setTimeout(() => handleForgotPin(), 2000);
    } else {
      setError(t('PinAttemptsRemaining', { count: MAX_ATTEMPTS - attemptsRef.current }));
    }
    bufRef.current = '';
    setDisplay('');
  }, [verifyPin, pinLength, enterApp, t, handleForgotPin]);

  const handleBackspace = useCallback(() => {
    setError(null);
    bufRef.current = bufRef.current.slice(0, -1);
    setDisplay(bufRef.current);
  }, []);

  return (
    <GlassScreen dark={dark}>
      <View style={styles.container}>
        <LinearGradient colors={['#0f76a8', '#14c08a']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.iconWrap}>
          <MaterialCommunityIcons name="lock-outline" size={48} color="#fff" />
        </LinearGradient>
        <Text style={[styles.title, { color: ink }]}>{t('PinEntryTitle')}</Text>
        <Text style={[styles.subtitle, { color: ink2 }]}>{t('PinEntrySubtitle')}</Text>
        {entryError && (
          <ErrorBanner
            visible
            message={t('SessionUnlockFailed')}
            onDismiss={() => setEntryError(false)}
            onRetry={enterApp}
          />
        )}
        <PinDots length={display.length} max={PIN_LENGTH_MAX} />
        {error && (
          <GlassCard dark={dark} radius={14} style={styles.errorCard}>
            <Text style={styles.errorText} testID="pin-attempts-remaining">{error}</Text>
          </GlassCard>
        )}
        {/* The count is the error card's own text above — "N attempt(s) remaining" — and it
            used to be repeated here as a separate line, so the customer read the same
            sentence twice and an automation assertion on the text matched two views. Do not
            add a second rendering of `PinAttemptsRemaining`; `PinEntryScreen.test.tsx` pins
            that it appears exactly once. */}
        <PinKeypad onDigit={handleDigit} onBackspace={handleBackspace} />
        {/* Back to the sensor: it is why this screen is here, and a user whose fingerprint
            works again must not be stuck on the keypad (#1052). */}
        {biometricEnabled && !entering && (
          <TouchableOpacity
            onPress={() => { void unlock.retry(); }}
            activeOpacity={0.7}
            style={styles.biometricRow}
            testID="pin-use-biometric"
          >
            <MaterialCommunityIcons name="fingerprint" size={22} color={ink2} />
            <Text style={[styles.biometricText, { color: ink2 }]}>{t('BiometricUseInstead')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={handleForgotPin} activeOpacity={0.7} style={styles.forgotRow} testID="pin-forgot">
          <Text style={[styles.forgotText, { color: ink2 }]}>{t('PinForgot')}</Text>
        </TouchableOpacity>
      </View>
    </GlassScreen>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  iconWrap: { width: 96, height: 96, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  subtitle: { fontSize: 14, fontWeight: '500', textAlign: 'center', marginBottom: 32, opacity: 0.7 },
  errorCard: { width: '100%', padding: 12, marginBottom: 12 },
  errorText: { color: '#e74c3c', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  biometricRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20, paddingVertical: 8 },
  biometricText: { fontSize: 14, fontWeight: '600' },
  forgotRow: { marginTop: 24, paddingVertical: 8 },
  forgotText: { fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
});
