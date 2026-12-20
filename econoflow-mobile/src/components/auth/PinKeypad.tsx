import React from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAppTheme } from '../../theme/useAppTheme';

export interface PinDotsProps {
  length: number;
  max: number;
  /** Extra spacing for the screen that owns the dots. */
  style?: StyleProp<ViewStyle>;
}

/** The row of dots that shows how many PIN digits have been typed. */
export const PinDots: React.FC<PinDotsProps> = ({ length, max, style }) => {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.dotsRow, style]}>
      {Array.from({ length: max }, (_, i) => {
        const filled = i < length;
        return (
          <View
            key={i}
            testID={filled ? 'pin-dot-filled' : 'pin-dot-empty'}
            style={[
              styles.dot,
              filled
                ? { backgroundColor: colors.primary }
                : { backgroundColor: 'transparent', borderWidth: 1, borderColor: `${colors.onSurface}33` },
            ]}
          />
        );
      })}
    </View>
  );
};

export interface PinKeypadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  disabled?: boolean;
}

/**
 * The numeric keypad shared by the setup, entry and lock screens (#896). Keeping one copy
 * means every PIN screen keeps the same test ids, layout and disabled behaviour.
 */
export const PinKeypad: React.FC<PinKeypadProps> = ({ onDigit, onBackspace, disabled }) => {
  const { colors } = useAppTheme();
  const keyBackground = `${colors.onSurface}14`;
  const keyText = { color: colors.onSurface };

  const renderKey = (digit: string) => (
    <TouchableOpacity
      key={digit}
      style={[styles.key, { backgroundColor: keyBackground }]}
      onPress={() => onDigit(digit)}
      disabled={disabled}
      activeOpacity={0.6}
      testID={`pin-key-${digit}`}
    >
      <Text style={[styles.keyText, keyText]}>{digit}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.keypad}>
      <View style={styles.keypadRow}>{renderKey('1')}{renderKey('2')}{renderKey('3')}</View>
      <View style={styles.keypadRow}>{renderKey('4')}{renderKey('5')}{renderKey('6')}</View>
      <View style={styles.keypadRow}>{renderKey('7')}{renderKey('8')}{renderKey('9')}</View>
      <View style={styles.keypadRow}>
        <View style={[styles.key, { backgroundColor: keyBackground }]} />
        {renderKey('0')}
        <TouchableOpacity
          style={[styles.key, { backgroundColor: keyBackground }]}
          onPress={onBackspace}
          disabled={disabled}
          activeOpacity={0.6}
          testID="pin-key-backspace"
        >
          <MaterialCommunityIcons
            name="backspace-outline"
            size={24}
            color={colors.onSurface}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  dotsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  keypad: {
    width: '100%',
    maxWidth: 280,
    gap: 12,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    gap: 12,
  },
  key: {
    width: 72,
    height: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 22,
    fontWeight: '700',
  },
});
