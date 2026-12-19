import { MD3Theme } from 'react-native-paper';

export interface AppCustomColors {
  success: string;
  warning: string;
  income: string;
  expense: string;
  /** Darker expense shade used in gradients. */
  expenseDeep: string;
  accentGreen: string;
  /** Foreground for content on coloured brand fills such as category chips and type pills. */
  onBrand: string;
}

export interface AppTheme extends MD3Theme {
  customColors: AppCustomColors;
}
