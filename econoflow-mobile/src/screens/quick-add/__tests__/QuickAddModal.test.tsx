import React from 'react';
import { DeviceEventEmitter, Platform, StyleSheet } from 'react-native';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react-native';

import { QuickAddModal } from '../QuickAddModal';

// ─── Safe-area mock ──────────────────────────────────────────────────────────

// Scriptable, so a case can give the sheet the insets a real device reports.
let mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));

// ─── Theme mock ──────────────────────────────────────────────────────────────

// Distinct values so a test can tell a theme colour from a hard-coded literal.
let mockTheme = {
  dark: false,
  colors: {
    primary: '#101010',
    onPrimary: '#101011',
    error: '#111111',
    surface: '#121212',
    surfaceVariant: '#131313',
    onSurface: '#141414',
    onSurfaceVariant: '#151515',
    // Mirrors Paper's default format: the app theme does not override this token.
    outlineVariant: 'rgba(202, 196, 208, 1)',
    scrim: 'rgba(0, 0, 0, 1)',
    shadow: '#181818',
  },
  customColors: {
    income: '#191919',
    expense: '#1a1a1a',
    expenseDeep: '#1a1a1b',
    accentGreen: '#1b1b1b',
    onBrand: '#1c1c1c',
  },
};

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => mockTheme,
}));

jest.mock('../../../theme/useAuroraSkin', () => ({
  auroraTokens: () => ({ ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

// ─── Sentry mock ─────────────────────────────────────────────────────────────

const mockCaptureError = jest.fn();
jest.mock('../../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

// ─── UI infrastructure mocks ─────────────────────────────────────────────────

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
      React.createElement(View, props as never, children),
  };
});

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

jest.mock('react-native-paper', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement(Text, props, children),
    HelperText: ({ children }: { children: React.ReactNode }) =>
      React.createElement(Text, null, children),
  };
});

jest.mock('../../../components/common/ErrorBanner', () => ({
  ErrorBanner: () => null,
}));

jest.mock('../../../components/auth/AuroraField', () => {
  const React = require('react');
  const { TextInput } = require('react-native');
  return {
    AuroraField: ({
      placeholder, value, onChangeText, testID,
    }: {
      placeholder?: string;
      value?: string;
      onChangeText?: (t: string) => void;
      testID?: string;
    }) =>
      React.createElement(TextInput, {
        testID: testID ?? placeholder,
        value,
        onChangeText,
      }),
  };
});

// ─── Store / utility mocks ───────────────────────────────────────────────────

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(() => ({
    selectedProject: {
      id: 'up-1',
      userId: 'u1',
      userName: 'Test',
      userEmail: 'test@test.com',
      accepted: true,
      role: 'Admin',
      project: { id: 'proj-1', name: 'My Project', preferredCurrency: 'EUR', isArchived: false },
    },
    currency: 'EUR',
  })),
}));

jest.mock('../../../utils/categoryTheme', () => ({
  getCategoryColor: () => '#0f76a8',
}));

jest.mock('../../../utils/categoryIcon', () => ({
  getCategoryIcon: () => 'tag',
}));

jest.mock('../../../utils/currency', () => ({
  getCurrencySymbol: () => '€',
}));

jest.mock('../../../utils/date', () => ({
  currentMonth: () => '2026-06',
  toDateOnly: (d: Date) => d.toISOString().split('T')[0],
  fromDateOnly: (s: string) => new Date(s),
  dateToMonth: () => '2026-06',
  defaultDateForMonth: () => new Date('2026-06-01'),
}));

jest.mock('../../../utils/patch', () => ({
  buildPatch: (fields: Record<string, unknown>) => Object.entries(fields).map(([path, value]) => ({ op: 'replace', path: `/${path}`, value })),
  buildExpenseItemPatch: (_idx: number, fields: Record<string, unknown>) => Object.entries(fields).map(([path, value]) => ({ op: 'replace', path: `/${path}`, value })),
}));

jest.mock('../../../utils/amountValidation', () => ({
  shouldShowAmountError: () => false,
}));

// Delegate to the real rule instead of a hard-coded `false`: the constant mock hid the
// required-name behaviour these tests claim to exercise (#1059).
jest.mock('../../../utils/nameValidation', () => {
  const actual = jest.requireActual('../../../utils/nameValidation');
  return { isNameRequired: (...args: unknown[]) => actual.isNameRequired(...args) };
});

jest.mock('../../../utils/apiErrors', () => ({
  extractApiErrors: () => ({}),
}));

// ─── Hook mocks ───────────────────────────────────────────────────────────────

const mockCreateIncomeMutate = jest.fn();
const mockCreateExpenseMutate = jest.fn();
const mockAddExpenseItemMutate = jest.fn();
const mockPatchExpenseMutate = jest.fn();
const mockPatchIncomeMutate = jest.fn();

jest.mock('../../../hooks/useCategories', () => ({
  useCategoriesForMonth: jest.fn(() => ({
    data: [
      {
        id: 'cat-1',
        name: 'Food',
        isArchived: false,
        displayOrder: 0,
        totalBudget: 100,
        totalWaste: 0,
        expenses: [],
      },
    ],
  })),
}));

jest.mock('../../../hooks/useExpenses', () => ({
  useExpensesForMonth: jest.fn(() => ({ data: [] })),
  useCreateExpense: jest.fn(() => ({
    mutate: mockCreateExpenseMutate,
    isPending: false,
  })),
  useAddExpenseItem: jest.fn(() => ({
    mutate: mockAddExpenseItemMutate,
    isPending: false,
  })),
  usePatchExpense: jest.fn(() => ({
    mutate: mockPatchExpenseMutate,
    isPending: false,
  })),
}));

jest.mock('../../../hooks/useIncomes', () => ({
  useCreateIncome: jest.fn(() => ({
    mutate: mockCreateIncomeMutate,
    isPending: false,
  })),
  usePatchIncome: jest.fn(() => ({
    mutate: mockPatchIncomeMutate,
    isPending: false,
  })),
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

const mockOnClose = jest.fn();

function renderModal(props: Partial<React.ComponentProps<typeof QuickAddModal>> = {}) {
  return render(
    <QuickAddModal
      visible
      onClose={mockOnClose}
      month="2026-06"
      {...props}
    />,
  );
}

// ─── Keyboard simulation ─────────────────────────────────────────────────────

const fireKeyboard = (eventName: string, screenY: number, height: number) => {
  DeviceEventEmitter.emit(eventName, {
    endCoordinates: { screenX: 0, screenY, width: 390, height },
    startCoordinates: { screenX: 0, screenY: 844, width: 390, height: 0 },
    duration: 0,
    easing: 'keyboard',
    isEventFromThisApp: true,
  });
};

const layoutSheet = (height: number) => {
  fireEvent(screen.getByTestId('quick-add-sheet'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
    persist: () => {},
  });
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('QuickAddModal — Sentry captureError', () => {
  beforeEach(() => {
    mockCaptureError.mockReset();
    mockOnClose.mockReset();
    mockCreateIncomeMutate.mockReset();
    mockCreateExpenseMutate.mockReset();
    mockAddExpenseItemMutate.mockReset();
    mockPatchExpenseMutate.mockReset();
    mockPatchIncomeMutate.mockReset();
  });

  it('calls captureError with createIncome action when createIncome mutation errors', async () => {
    const err = new Error('Create income failed');
    mockCreateIncomeMutate.mockImplementation(
      (_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => {
        opts?.onError?.(err);
      },
    );

    await act(async () => { renderModal(); });

    // Switch to income type
    await act(async () => {
      fireEvent.press(screen.getByText('LabelIncome'));
    });

    // Fill the required name field — submitting an empty name is not what this test covers.
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('FieldName'), 'Groceries');
    });

    // Submit
    await act(async () => {
      fireEvent.press(screen.getByText('ButtonAdd'));
    });

    await waitFor(() => {
      expect(mockCaptureError).toHaveBeenCalledWith(
        err,
        { screen: 'QuickAddModal', action: 'createIncome' },
      );
    });
  });

  it('calls captureError with createExpense action when createExpense mutation errors', async () => {
    const err = new Error('Create expense failed');
    mockCreateExpenseMutate.mockImplementation(
      (_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => {
        opts?.onError?.(err);
      },
    );

    await act(async () => { renderModal({ defaultCategoryId: 'cat-1' }); });

    // Fill the required name field — submitting an empty name is not what this test covers.
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('FieldName'), 'Groceries');
    });

    // Submit — category is pre-selected via defaultCategoryId
    await act(async () => {
      fireEvent.press(screen.getByText('ButtonAdd'));
    });

    await waitFor(() => {
      expect(mockCaptureError).toHaveBeenCalledWith(
        err,
        { screen: 'QuickAddModal', action: 'createExpense' },
      );
    });
  });

  it('calls captureError with addExpenseItem action when addExpenseItem mutation errors', async () => {
    const err = new Error('Add expense item failed');
    mockAddExpenseItemMutate.mockImplementation(
      (_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => {
        opts?.onError?.(err);
      },
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: [
        { id: 'exp-1', name: 'Groceries', amount: 50, budget: 100, items: [] },
      ],
    });

    await act(async () => { renderModal({ defaultCategoryId: 'cat-1', defaultExpenseId: 'exp-1' }); });

    await act(async () => {
      fireEvent.press(screen.getByText('ButtonAdd'));
    });

    await waitFor(() => {
      expect(mockCaptureError).toHaveBeenCalledWith(
        err,
        { screen: 'QuickAddModal', action: 'addExpenseItem' },
      );
    });
  });

  it('calls captureError with updateExpense action when patchExpense mutation errors in edit mode', async () => {
    const err = new Error('Patch expense failed');
    mockPatchExpenseMutate.mockImplementation(
      (_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => {
        opts?.onError?.(err);
      },
    );

    const editMode = {
      type: 'expense' as const,
      id: 'exp-1',
      categoryId: 'cat-1',
      hasItems: false,
      initialValues: { name: 'Groceries', amount: 50, date: '2026-06-01', isDeductible: false, budget: 0 },
    };

    await act(async () => { renderModal({ editMode }); });

    await act(async () => {
      fireEvent.press(screen.getByText('ButtonSave'));
    });

    await waitFor(() => {
      expect(mockCaptureError).toHaveBeenCalledWith(
        err,
        { screen: 'QuickAddModal', action: 'updateExpense' },
      );
    });
  });

  it('calls captureError with updateIncome action when patchIncome mutation errors in edit mode', async () => {
    const err = new Error('Patch income failed');
    mockPatchIncomeMutate.mockImplementation(
      (_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => {
        opts?.onError?.(err);
      },
    );

    const editMode = {
      type: 'income' as const,
      id: 'inc-1',
      initialValues: { name: 'Salary', amount: 3000, date: '2026-06-01' },
    };

    await act(async () => { renderModal({ editMode }); });

    await act(async () => {
      fireEvent.press(screen.getByText('ButtonSave'));
    });

    await waitFor(() => {
      expect(mockCaptureError).toHaveBeenCalledWith(
        err,
        { screen: 'QuickAddModal', action: 'updateIncome' },
      );
    });
  });

  it('calls captureError with updateExpenseItem action when patchExpense errors on edit-expenseItem path', async () => {
    const err = new Error('Patch expense item failed');
    mockPatchExpenseMutate.mockImplementation(
      (_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => {
        opts?.onError?.(err);
      },
    );

    const editMode = {
      type: 'expenseItem' as const,
      id: 'exp-1',
      categoryId: 'cat-1',
      itemIndex: 0,
      initialValues: { name: 'Groceries', amount: 50, date: '2026-06-01', isDeductible: false },
    };

    await act(async () => { renderModal({ editMode }); });

    await act(async () => {
      fireEvent.press(screen.getByText('ButtonSave'));
    });

    await waitFor(() => {
      expect(mockCaptureError).toHaveBeenCalledWith(
        err,
        { screen: 'QuickAddModal', action: 'updateExpenseItem' },
      );
    });
  });

  it('saves an edited expense item whose name is empty (#1059)', async () => {
    const editMode = {
      type: 'expenseItem' as const,
      id: 'exp-1',
      categoryId: 'cat-1',
      itemIndex: 0,
      initialValues: { name: '', amount: 12, date: '2026-06-01', isDeductible: true },
    };

    await act(async () => { renderModal({ editMode }); });

    await act(async () => {
      fireEvent.press(screen.getByText('ButtonSave'));
    });

    // An empty name on an expense item is valid: the patch must be sent with the empty name
    // rather than being dropped by a `required` rule on the name field.
    expect(screen.queryByText('RequiredField')).toBeNull();
    expect(mockPatchExpenseMutate).toHaveBeenCalledTimes(1);
    expect(mockPatchExpenseMutate.mock.calls[0][0]).toEqual(
      expect.arrayContaining([{ op: 'replace', path: '/name', value: '' }]),
    );
  });

  it('uses the ScrollView keyboard insets on iOS and does not pad the wrapper', async () => {
    await act(async () => { renderModal(); });
    await act(async () => { layoutSheet(844); });
    await act(async () => { fireKeyboard('keyboardWillShow', 514, 330); });

    const scroll = screen.getByTestId('quick-add-scroll');
    expect(scroll).toBeTruthy();
    expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');

    // Single mechanism: the wrapper must not also add keyboard padding.
    const sheetStyle = StyleSheet.flatten(screen.getByTestId('quick-add-sheet').props.style);
    expect(sheetStyle.paddingBottom).toBeUndefined();
  });

  it('pads the sheet above the keyboard on Android, where the window no longer resizes', async () => {
    // Expo Android is edge-to-edge, so automaticallyAdjustKeyboardInsets (iOS-only)
    // cannot be the strategy there; the wrapper is the one active avoidance mechanism.
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      await act(async () => { renderModal(); });
      await act(async () => { layoutSheet(844); });
      await act(async () => { fireKeyboard('keyboardDidShow', 514, 330); });

      await waitFor(() => {
        const sheetStyle = StyleSheet.flatten(screen.getByTestId('quick-add-sheet').props.style);
        expect(sheetStyle.paddingBottom).toBe(330);
      });
    } finally {
      platform.restore();
    }
  });

  it('uses month prop, not date-derived month, when defaultExpenseId is set for a future month', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const useExpensesMock = jest.requireMock('../../../hooks/useExpenses') as any;
    useExpensesMock.useExpensesForMonth.mockClear();

    await act(async () => {
      renderModal({ month: '2026-08', defaultCategoryId: 'cat-1', defaultExpenseId: 'exp-1' });
    });

    const calls = useExpensesMock.useExpensesForMonth.mock.calls;
    const lastCall = calls[calls.length - 1];
    // lastCall[0] = projectId, lastCall[1] = categoryId, lastCall[2] = month
    expect(lastCall[2]).toBe('2026-08');
  });

});

describe('QuickAddModal — content-sized sheet (#1055)', () => {
  beforeEach(() => {
    mockInsets = { top: 47, bottom: 34, left: 0, right: 0 };
  });

  afterEach(() => {
    mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
  });

  const flatPanelStyle = () => {
    const panel = screen.getByTestId('quick-add-panel');
    return StyleSheet.flatten(panel.props.style);
  };

  it('lets content decide the height, bounded by the available space, with no fixed height', async () => {
    await act(async () => { renderModal(); });

    const style = flatPanelStyle();
    expect(style.height).toBeUndefined();
    expect(style.maxHeight).toBe('100%');
  });

  it('keeps the sheet clear of the top safe area and the content clear of the bottom one', async () => {
    await act(async () => { renderModal(); });

    const sheetStyle = StyleSheet.flatten(screen.getByTestId('quick-add-sheet').props.style);
    expect(sheetStyle.paddingTop).toBe(47);

    const scroll = screen.getByTestId('quick-add-scroll');
    const style = StyleSheet.flatten(scroll.props.contentContainerStyle);
    expect(style.paddingBottom).toBe(44 + 34);
  });

  it('keeps the pull-down handle wired to the pan responder', async () => {
    await act(async () => { renderModal(); });

    const handle = screen.getByTestId('quick-add-handle');
    expect(handle.props.onStartShouldSetResponder).toEqual(expect.any(Function));
    expect(handle.props.onResponderMove).toEqual(expect.any(Function));
    expect(handle.props.onResponderRelease).toEqual(expect.any(Function));
  });

  const modes: [string, Partial<React.ComponentProps<typeof QuickAddModal>>][] = [
    ['add expense', {}],
    ['add income', { defaultType: 'income' }],
    ['add expense item', { defaultCategoryId: 'cat-1', defaultExpenseId: 'exp-1' }],
    ['edit expense', {
      editMode: {
        type: 'expense' as const,
        id: 'exp-1',
        categoryId: 'cat-1',
        hasItems: false,
        initialValues: { name: 'Groceries', amount: 50, date: '2026-06-01', isDeductible: false, budget: 0 },
      },
    }],
    ['edit income', {
      editMode: {
        type: 'income' as const,
        id: 'inc-1',
        initialValues: { name: 'Salary', amount: 3000, date: '2026-06-01' },
      },
    }],
    ['edit expense item', {
      editMode: {
        type: 'expenseItem' as const,
        id: 'exp-1',
        categoryId: 'cat-1',
        itemIndex: 0,
        initialValues: { name: 'Groceries', amount: 50, date: '2026-06-01', isDeductible: false },
      },
    }],
  ];

  it.each(modes)('sizes the sheet with no fixed height in %s mode', async (_mode, props) => {
    await act(async () => { renderModal(props); });

    const style = flatPanelStyle();
    expect(style.height).toBeUndefined();
    expect(style.maxHeight).toBe('100%');
  });
});

describe('QuickAddModal — theme colours', () => {
  it('draws the panel, backdrop and primary action from the theme', async () => {
    await act(async () => { renderModal(); });

    const panelStyle = StyleSheet.flatten(screen.getByTestId('quick-add-panel').props.style);
    expect(panelStyle.backgroundColor).toBe(mockTheme.colors.surface);

    const backdropStyle = StyleSheet.flatten(screen.getByTestId('quick-add-backdrop').props.style);
    expect(backdropStyle.backgroundColor).toBe(mockTheme.colors.scrim);
    // The scrim token is an rgba() string; dim it with opacity, never by appending alpha digits.
    expect(backdropStyle.opacity).toBe(0.6);

    expect(StyleSheet.flatten(screen.getByText('ButtonAdd').props.style).color)
      .toBe(mockTheme.colors.onPrimary);
    expect(screen.getByTestId('quick-add-submit-gradient').props.colors)
      .toEqual([mockTheme.colors.primary, mockTheme.customColors.accentGreen]);
  });

  it('paints the amount and the type pill with income/expense theme colours', async () => {
    await act(async () => { renderModal(); });

    expect(StyleSheet.flatten(screen.getByTestId('quick-add-amount-value').props.style).color)
      .toBe(mockTheme.customColors.expense);
    expect(screen.getByTestId('quick-add-type-gradient').props.colors)
      .toEqual([mockTheme.customColors.expense, mockTheme.customColors.expenseDeep]);
    expect(StyleSheet.flatten(screen.getByText('LabelExpenses').props.style).color)
      .toBe(mockTheme.customColors.onBrand);

    await act(async () => { fireEvent.press(screen.getByText('LabelIncome')); });

    expect(StyleSheet.flatten(screen.getByTestId('quick-add-amount-value').props.style).color)
      .toBe(mockTheme.customColors.income);
    expect(screen.getByTestId('quick-add-type-gradient').props.colors)
      .toEqual([mockTheme.customColors.accentGreen, mockTheme.customColors.income]);
    expect(StyleSheet.flatten(screen.getByText('LabelIncome').props.style).color)
      .toBe(mockTheme.customColors.onBrand);
  });

  it('uses the theme foreground on a selected category chip', async () => {
    await act(async () => { renderModal(); });

    const chip = screen.getByTestId('quick-add-category-cat-1');
    await act(async () => { fireEvent.press(chip); });

    const selectedChip = screen.getByTestId('quick-add-category-cat-1');
    expect(StyleSheet.flatten(within(selectedChip).getByText('Food').props.style).color)
      .toBe(mockTheme.customColors.onBrand);
  });

  it('paints a selected expense chip with the primary fill and its onPrimary foreground', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const useExpensesMock = jest.requireMock('../../../hooks/useExpenses') as any;
    useExpensesMock.useExpensesForMonth.mockReturnValue({
      data: [{ id: 'exp-1', name: 'Groceries', amount: 50, budget: 100, items: [] }],
    });

    try {
      await act(async () => { renderModal(); });
      await act(async () => { fireEvent.press(screen.getByTestId('quick-add-category-cat-1')); });
      await act(async () => { fireEvent.press(screen.getByTestId('quick-add-expense-exp-1')); });

      const chip = screen.getByTestId('quick-add-expense-exp-1');
      expect(StyleSheet.flatten(chip.props.style).backgroundColor).toBe(mockTheme.colors.primary);
      expect(StyleSheet.flatten(within(chip).getByText('Groceries').props.style).color)
        .toBe(mockTheme.colors.onPrimary);
    } finally {
      useExpensesMock.useExpensesForMonth.mockReturnValue({ data: [] });
    }
  });

  it('themes the deductible switch from the outlineVariant and primary tokens', async () => {
    await act(async () => { renderModal(); });

    const trackColor = () => StyleSheet.flatten(
      screen.getByTestId('quick-add-deductible-track').props.style,
    ).backgroundColor;

    expect(trackColor()).toBe(mockTheme.colors.outlineVariant);

    await act(async () => { fireEvent.press(screen.getByText('LabelDeductible')); });

    expect(trackColor()).toBe(mockTheme.colors.primary);
    const thumbStyle = StyleSheet.flatten(screen.getByTestId('quick-add-deductible-thumb').props.style);
    expect(thumbStyle.backgroundColor).toBe(mockTheme.colors.onPrimary);
    expect(thumbStyle.shadowColor).toBe(mockTheme.colors.shadow);
  });
});

describe('QuickAddModal — net spend after refunds (#699)', () => {
  it('shows net amounts for the selected category and the selected expense', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const useExpensesMock = jest.requireMock('../../../hooks/useExpenses') as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const useCategoriesMock = jest.requireMock('../../../hooks/useCategories') as any;

    useCategoriesMock.useCategoriesForMonth.mockReturnValue({
      data: [
        {
          id: 'cat-1',
          name: 'Food',
          isArchived: false,
          displayOrder: 0,
          totalBudget: 200,
          totalWaste: 0,
          expenses: [
            {
              id: 'exp-1',
              name: 'Groceries',
              amount: 50,
              refundedAmount: 20,
              netAmount: 30,
              budget: 100,
              items: [],
              refunds: [],
            },
            {
              id: 'exp-2',
              name: 'Snacks',
              amount: 20,
              refundedAmount: 0,
              netAmount: 20,
              budget: 100,
              items: [],
              refunds: [],
            },
          ],
        },
      ],
    });
    useExpensesMock.useExpensesForMonth.mockReturnValue({
      data: [
        {
          id: 'exp-1',
          name: 'Groceries',
          amount: 50,
          refundedAmount: 20,
          netAmount: 30,
          budget: 100,
          items: [],
          refunds: [],
        },
        {
          id: 'exp-2',
          name: 'Snacks',
          amount: 20,
          refundedAmount: 0,
          netAmount: 20,
          budget: 100,
          items: [],
          refunds: [],
        },
      ],
    });

    try {
      await act(async () => { renderModal(); });
      await act(async () => { fireEvent.press(screen.getByTestId('quick-add-category-cat-1')); });

      // Category net spend is 30 + 20 = 50 (gross would be 70).
      expect(screen.getByTestId('quick-add-budget-spent')).toHaveTextContent('€50.00');

      await act(async () => { fireEvent.press(screen.getByTestId('quick-add-expense-exp-1')); });
      expect(screen.getByTestId('quick-add-budget-spent')).toHaveTextContent('€30.00');
    } finally {
      useExpensesMock.useExpensesForMonth.mockReturnValue({ data: [] });
      useCategoriesMock.useCategoriesForMonth.mockReturnValue({
        data: [
          {
            id: 'cat-1',
            name: 'Food',
            isArchived: false,
            displayOrder: 0,
            totalBudget: 100,
            totalWaste: 0,
            expenses: [],
          },
        ],
      });
    }
  });
});
