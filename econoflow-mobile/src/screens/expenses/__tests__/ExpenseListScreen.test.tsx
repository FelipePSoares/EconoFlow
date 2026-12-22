import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ExpenseListScreen } from '../ExpenseListScreen';
import type { Expense, ExpenseItem } from '../../../api/types';

// ─── Sentry mock ──────────────────────────────────────────────────────────────

const mockCaptureError = jest.fn();
jest.mock('../../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

// ─── UI infrastructure mocks ──────────────────────────────────────────────────

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('i18next', () => ({ language: 'en' }));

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

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: { primary: '#0f76a8', error: '#e74c3c' },
    customColors: { income: '#2ecc71', expense: '#e74c3c' },
  }),
}));

jest.mock('../../../components/common/GlassScreen', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassScreen: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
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

jest.mock('../../../components/common/LoadingIndicator', () => ({
  LoadingIndicator: () => null,
}));

const MockSwipeableRow = jest.fn(
  (_props: { onAction?: () => void; disabled?: boolean; children?: unknown }) => null,
);
jest.mock('../../../components/common/SwipeableRow', () => {
  const React = require('react');
  return {
    SwipeableRow: (props: unknown) => {
      MockSwipeableRow(props as Record<string, unknown>);
      return React.createElement(
        React.Fragment,
        null,
        (props as Record<string, unknown>).children,
      );
    },
  };
});

const MockUndoToast = jest.fn(
  (_props: { visible?: boolean; onUndo?: () => void; onDismiss?: () => void; message?: string }) => null,
);
jest.mock('../../../components/common/UndoToast', () => ({
  UndoToast: (props: unknown) => MockUndoToast(props as { visible?: boolean; onUndo?: () => void; onDismiss?: () => void; message?: string }),
}));

jest.mock('../../../components/common/DonutRing', () => ({
  DonutRing: () => null,
}));

jest.mock('../../../components/common/MonthNavigator', () => ({
  MonthNavigator: () => null,
}));

jest.mock('../../quick-add/QuickAddModal', () => ({
  QuickAddModal: () => null,
}));

jest.mock('../../../utils/date', () => ({
  fromDateOnly: jest.fn(() => new Date('2024-01-15')),
  formatMonthLabel: jest.fn(() => 'January 2024'),
}));

jest.mock('../../../utils/budget', () => ({
  toggleSetItem: jest.fn((set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }),
  calculateExpensesOverspend: jest.fn(() => 0),
}));

jest.mock('../../../utils/categoryTheme', () => ({
  getCategoryColor: jest.fn(() => '#e74c3c'),
}));

jest.mock('../../../utils/categoryIcon', () => ({
  getCategoryIcon: jest.fn(() => 'food'),
}));

jest.mock('../../../utils/currency', () => ({
  getCurrencySymbol: jest.fn(() => '€'),
}));

jest.mock('../../../utils/format', () => ({
  formatAmount: jest.fn((n: number) => String(n)),
}));

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useIsFocused: jest.fn(() => true),
}));

// ─── Store / hook mocks ───────────────────────────────────────────────────────

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(() => ({
    selectedProject: { project: { id: 'proj-1' }, role: 'Manager' },
    currency: 'EUR',
  })),
}));

jest.mock('../../../store/quickAddStore', () => ({
  useQuickAddStore: jest.fn((selector: (s: Record<string, unknown>) => unknown) =>
    selector({ setCategoryId: jest.fn(), setViewedMonth: jest.fn() }),
  ),
}));

const mockDeleteExpenseMutate = jest.fn();
const mockDeleteExpenseItemMutate = jest.fn();
const mockRestoreExpenseMutate = jest.fn();
const mockRestoreExpenseItemMutate = jest.fn();
const mockDeleteRefundMutate = jest.fn();
const mockRestoreRefundMutate = jest.fn();

jest.mock('../../../hooks/useExpenses', () => ({
  useExpensesForMonth: jest.fn(() => ({
    data: [],
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
  })),
  useDeleteExpense: jest.fn(() => ({ mutate: mockDeleteExpenseMutate })),
  useDeleteExpenseItem: jest.fn(() => ({ mutate: mockDeleteExpenseItemMutate })),
  useRestoreExpense: jest.fn(() => ({ mutate: mockRestoreExpenseMutate })),
  useRestoreExpenseItem: jest.fn(() => ({ mutate: mockRestoreExpenseItemMutate })),
}));

jest.mock('../../../hooks/useRefunds', () => ({
  useDeleteRefund: jest.fn(() => ({ mutate: mockDeleteRefundMutate })),
  useRestoreRefund: jest.fn(() => ({ mutate: mockRestoreRefundMutate })),
}));

// ─── Navigation mock ──────────────────────────────────────────────────────────

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockNavigation = {
  goBack: mockGoBack,
  navigate: mockNavigate,
} as unknown as React.ComponentProps<typeof ExpenseListScreen>['navigation'];

const mockRoute = {
  key: 'ExpenseList',
  name: 'ExpenseList' as const,
  params: {
    categoryId: 'cat-1',
    categoryName: 'Food',
    month: '2024-01',
    categoryIndex: 0,
  },
} as unknown as React.ComponentProps<typeof ExpenseListScreen>['route'];

// ─── Test data ────────────────────────────────────────────────────────────────

const MOCK_EXPENSE: Expense = {
  id: 'exp-1',
  name: 'Lunch',
  amount: 15,
  refundedAmount: 0,
  netAmount: 15,
  budget: 20,
  date: '2024-01-15',
  isDeductible: false,
  items: [],
  attachments: [],
  refunds: [],
};

const MOCK_REFUND = {
  id: 'ref-1',
  name: 'Returned shoes',
  date: '2024-01-10',
  amount: 5,
};

const MOCK_REFUNDED_EXPENSE: Expense = {
  ...MOCK_EXPENSE,
  refundedAmount: 5,
  netAmount: 10,
  refunds: [MOCK_REFUND],
};

const MOCK_ITEM: ExpenseItem = {
  id: 'item-1',
  name: 'Coffee',
  amount: 5,
  date: '2024-01-15',
  isDeductible: false,
  attachments: [],
};

const MOCK_EXPENSE_WITH_ITEMS: Expense = {
  ...MOCK_EXPENSE,
  amount: 5,
  netAmount: 5,
  items: [MOCK_ITEM],
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ExpenseListScreen — captureError', () => {
  beforeEach(() => {
    MockSwipeableRow.mockReset();
    MockUndoToast.mockReset();
    mockDeleteExpenseMutate.mockReset();
    mockDeleteExpenseItemMutate.mockReset();
    mockRestoreExpenseMutate.mockReset();
    mockRestoreExpenseItemMutate.mockReset();
    mockGoBack.mockReset();
    mockCaptureError.mockReset();

    // reset to healthy state
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: [],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useDeleteExpense.mockReturnValue({
      mutate: mockDeleteExpenseMutate,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useRestoreExpense.mockReturnValue({
      mutate: mockRestoreExpenseMutate,
    });
  });

  it('calls captureError with fetchExpenses action when query returns an error', async () => {
    const fetchError = new Error('network error');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: fetchError,
      refetch: jest.fn(),
    });

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    await waitFor(() =>
      expect(mockCaptureError).toHaveBeenCalledWith(
        fetchError,
        expect.objectContaining({ screen: 'ExpenseListScreen', action: 'fetchExpenses' }),
      ),
    );
  });

  it('calls captureError with deleteExpense action when deleteExpense mutation fails', async () => {
    const deleteError = new Error('delete failed');
    mockDeleteExpenseMutate.mockImplementation(
      (_id: string, opts?: { onError?: (e: unknown) => void }) => {
        opts?.onError?.(deleteError);
      },
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: [MOCK_EXPENSE],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    // Trigger the swipeable row's onAction (delete)
    const swipeableCall = MockSwipeableRow.mock.calls.find(
      (call) => typeof call[0]?.onAction === 'function',
    );
    expect(swipeableCall).toBeTruthy();
    const onAction = swipeableCall![0].onAction!;

    await act(async () => { onAction(); });

    await waitFor(() =>
      expect(mockCaptureError).toHaveBeenCalledWith(
        deleteError,
        expect.objectContaining({ screen: 'ExpenseListScreen', action: 'deleteExpense' }),
      ),
    );
  });

  it('calls captureError with restoreExpense action when restoreExpense mutation fails', async () => {
    const restoreError = new Error('restore failed');
    mockRestoreExpenseMutate.mockImplementation(
      (_id: string, opts?: { onError?: (e: unknown) => void }) => {
        opts?.onError?.(restoreError);
      },
    );

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    // Trigger the UndoToast onUndo callback (restoreExpense is called from there)
    const undoCall = MockUndoToast.mock.calls[MockUndoToast.mock.calls.length - 1];
    expect(undoCall).toBeTruthy();

    // Set up undo state by triggering a delete first (to populate expenseId)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: [MOCK_EXPENSE],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });
    mockDeleteExpenseMutate.mockImplementation(jest.fn()); // no-op for delete

    // Re-render with expense data
    MockSwipeableRow.mockReset();
    MockUndoToast.mockReset();

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    // Trigger delete to set undoState
    const swipeableCall = MockSwipeableRow.mock.calls.find(
      (call) => typeof call[0]?.onAction === 'function',
    );
    expect(swipeableCall).toBeTruthy();
    await act(async () => { swipeableCall![0].onAction!(); });

    // Now trigger undo (restoreExpense)
    const latestUndoCall = MockUndoToast.mock.calls[MockUndoToast.mock.calls.length - 1];
    expect(latestUndoCall).toBeTruthy();
    const latestOnUndo = latestUndoCall[0]?.onUndo!;

    await act(async () => { latestOnUndo(); });

    await waitFor(() =>
      expect(mockCaptureError).toHaveBeenCalledWith(
        restoreError,
        expect.objectContaining({ screen: 'ExpenseListScreen', action: 'restoreExpense' }),
      ),
    );
  });

  it('calls captureError with deleteExpenseItem action when deleteExpenseItem mutation fails', async () => {
    const deleteItemError = new Error('delete item failed');
    mockDeleteExpenseItemMutate.mockImplementation(
      (_data: unknown, opts?: { onError?: (e: unknown) => void }) => {
        opts?.onError?.(deleteItemError);
      },
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: [MOCK_EXPENSE_WITH_ITEMS],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    // Expand the expense group to reveal its items
    MockSwipeableRow.mockClear();
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });

    // The item-level SwipeableRow is the last call after expansion
    const allCalls = MockSwipeableRow.mock.calls.filter(
      (call) => typeof call[0]?.onAction === 'function',
    );
    const itemCall = allCalls.at(-1);
    expect(itemCall).toBeTruthy();

    await act(async () => { itemCall![0].onAction!(); });

    await waitFor(() =>
      expect(mockCaptureError).toHaveBeenCalledWith(
        deleteItemError,
        expect.objectContaining({ screen: 'ExpenseListScreen', action: 'deleteExpenseItem' }),
      ),
    );
  });

  it('calls captureError with restoreExpenseItem action when restoreExpenseItem mutation fails', async () => {
    const restoreItemError = new Error('restore item failed');
    mockRestoreExpenseItemMutate.mockImplementation(
      (_data: unknown, opts?: { onError?: (e: unknown) => void }) => {
        opts?.onError?.(restoreItemError);
      },
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: [MOCK_EXPENSE_WITH_ITEMS],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });
    mockDeleteExpenseItemMutate.mockImplementation(jest.fn()); // no-op delete item

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    // Expand the expense group to reveal items
    MockSwipeableRow.mockClear();
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });

    // Trigger item delete to populate undoState with both expenseId and itemId
    const allCalls = MockSwipeableRow.mock.calls.filter(
      (call) => typeof call[0]?.onAction === 'function',
    );
    const itemCall = allCalls.at(-1);
    expect(itemCall).toBeTruthy();
    await act(async () => { itemCall![0].onAction!(); });

    // Trigger undo — because undoState has itemId, restoreExpenseItem.mutate is called
    const latestUndoCall = MockUndoToast.mock.calls[MockUndoToast.mock.calls.length - 1];
    expect(latestUndoCall).toBeTruthy();
    const onUndo: () => void = latestUndoCall[0]?.onUndo!;
    expect(onUndo).toBeDefined();

    await act(async () => { onUndo(); });

    await waitFor(() =>
      expect(mockCaptureError).toHaveBeenCalledWith(
        restoreItemError,
        expect.objectContaining({ screen: 'ExpenseListScreen', action: 'restoreExpenseItem' }),
      ),
    );
  });

  it('does not call captureError when query succeeds', async () => {
    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    expect(mockCaptureError).not.toHaveBeenCalled();
  });
});

// ─── Attachments entry point ──────────────────────────────────────────────────

describe('ExpenseListScreen — attachments entry point', () => {
  const setExpenses = (expenses: Expense[]) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: expenses,
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });
  };

  const setRole = (role: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../store/projectStore') as any).useProjectStore.mockReturnValue({
      selectedProject: { project: { id: 'proj-1' }, role },
      currency: 'EUR',
    });
  };

  beforeEach(() => {
    mockNavigate.mockReset();
    setRole('Manager');
    setExpenses([MOCK_EXPENSE]);
  });

  it('navigates to the attachments screen with the expense payload', async () => {
    await render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);

    await fireEvent.press(screen.getByTestId('expense-attachments-exp-1'));

    expect(mockNavigate).toHaveBeenCalledWith('RecordAttachments', {
      kind: 'expense',
      id: 'exp-1',
      categoryId: 'cat-1',
      month: '2024-01',
      title: 'Lunch',
    });
  });

  it('hides the attachments entry point from viewers', async () => {
    setRole('Viewer');

    await render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);

    expect(screen.queryByTestId('expense-attachments-exp-1')).toBeNull();
  });
});

// ─── Refunds (#699) ──────────────────────────────────────────────────────────

describe('ExpenseListScreen — refunds', () => {
  const setExpenses = (expenses: Expense[]) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../hooks/useExpenses') as any).useExpensesForMonth.mockReturnValue({
      data: expenses,
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });
  };

  const setRole = (role: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest.requireMock('../../../store/projectStore') as any).useProjectStore.mockReturnValue({
      selectedProject: { project: { id: 'proj-1' }, role },
      currency: 'EUR',
    });
  };

  beforeEach(() => {
    mockNavigate.mockReset();
    mockGoBack.mockReset();
    mockCaptureError.mockReset();
    mockDeleteRefundMutate.mockReset();
    mockRestoreRefundMutate.mockReset();
    MockSwipeableRow.mockReset();
    MockUndoToast.mockReset();
    setRole('Manager');
    setExpenses([MOCK_REFUNDED_EXPENSE]);
  });

  it('shows the net amount and a refunded indicator on a refunded expense row', async () => {
    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    const amount = screen.getByTestId('expense-amount-exp-1');
    expect(amount).toHaveTextContent(/10/);
    expect(amount).not.toHaveTextContent(/15/);

    const indicator = screen.getByTestId('expense-refunded-exp-1');
    expect(indicator).toHaveTextContent(/5/);
  });

  it('shows the gross amount and no refunded indicator when there are no refunds', async () => {
    setExpenses([MOCK_EXPENSE]);

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    expect(screen.getByTestId('expense-amount-exp-1')).toHaveTextContent(/15/);
    expect(screen.queryByTestId('expense-refunded-exp-1')).toBeNull();
  });

  it('uses the net amount in the summary total', async () => {
    setExpenses([MOCK_REFUNDED_EXPENSE, { ...MOCK_EXPENSE, id: 'exp-2', netAmount: 5 }]);

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    // 10 net + 5 net = 15 net (gross would be 30)
    expect(screen.getByTestId('expense-total')).toHaveTextContent(/15/);
  });

  it('shows a refund summary by default and lists the refunds after opening it', async () => {
    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });

    expect(screen.queryByTestId('refund-row-ref-1')).toBeNull();
    const summary = screen.getByTestId('expense-refund-toggle-exp-1');
    expect(summary).toHaveTextContent('LabelRefundSummarySingle');
    expect(summary.props.accessibilityState?.expanded).toBe(false);

    await act(async () => {
      fireEvent.press(summary);
    });

    expect(screen.getByTestId('expense-refund-toggle-exp-1').props.accessibilityState?.expanded).toBe(true);
    expect(screen.getByTestId('refund-row-ref-1')).toBeTruthy();
    expect(screen.getByText('Returned shoes')).toBeTruthy();
    expect(screen.getByTestId('refund-date-ref-1')).toBeTruthy();
    expect(screen.getByTestId('refund-amount-ref-1')).toHaveTextContent(/5/);
  });

  it('shows a compact add-refund action instead of an empty hint when the expense has no refunds', async () => {
    setExpenses([MOCK_EXPENSE]);

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });

    expect(screen.queryByTestId('refunds-empty-exp-1')).toBeNull();
    expect(screen.queryByText('LabelNoRefunds')).toBeNull();
    expect(screen.getByTestId('refund-add-exp-1')).toBeTruthy();
  });

  it('navigates to the refund form from the add-refund entry point', async () => {
    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expense-refund-toggle-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('refund-add-exp-1'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('RefundForm', {
      categoryId: 'cat-1',
      month: '2024-01',
      expenseId: 'exp-1',
      expenseAmount: 15,
      refundedAmount: 5,
      expenseDate: '2024-01-15',
    });
  });

  it('navigates to the refund form in edit mode with the initial values', async () => {
    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expense-refund-toggle-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('refund-edit-ref-1'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('RefundForm', {
      categoryId: 'cat-1',
      month: '2024-01',
      expenseId: 'exp-1',
      expenseAmount: 15,
      refundedAmount: 5,
      expenseDate: '2024-01-15',
      refundId: 'ref-1',
      initialValues: { name: 'Returned shoes', amount: 5, date: '2024-01-10' },
    });
  });

  it('deletes a refund and restores it through the undo toast', async () => {
    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expense-refund-toggle-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('refund-delete-ref-1'));
    });

    expect(mockDeleteRefundMutate).toHaveBeenCalledWith(
      { expenseId: 'exp-1', refundId: 'ref-1' },
      expect.objectContaining({ onError: expect.any(Function) }),
    );

    const latestUndoCall = MockUndoToast.mock.calls[MockUndoToast.mock.calls.length - 1];
    expect(latestUndoCall[0]?.visible).toBe(true);
    await act(async () => {
      latestUndoCall[0]?.onUndo?.();
    });

    expect(mockRestoreRefundMutate).toHaveBeenCalledWith(
      { expenseId: 'exp-1', refundId: 'ref-1' },
      expect.objectContaining({ onError: expect.any(Function) }),
    );
  });

  it('hides refund write controls from viewers', async () => {
    setRole('Viewer');

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expense-refund-toggle-exp-1'));
    });

    expect(screen.getByTestId('refund-row-ref-1')).toBeTruthy();
    expect(screen.queryByTestId('refund-add-exp-1')).toBeNull();
    expect(screen.queryByTestId('refund-edit-ref-1')).toBeNull();
    expect(screen.queryByTestId('refund-delete-ref-1')).toBeNull();
  });

  it('calls captureError with deleteRefund action when a refund delete fails', async () => {
    const deleteError = new Error('delete refund failed');
    mockDeleteRefundMutate.mockImplementation(
      (_data: unknown, opts?: { onError?: (e: unknown) => void }) => {
        opts?.onError?.(deleteError);
      },
    );

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expense-refund-toggle-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('refund-delete-ref-1'));
    });

    await waitFor(() =>
      expect(mockCaptureError).toHaveBeenCalledWith(
        deleteError,
        expect.objectContaining({ screen: 'ExpenseListScreen', action: 'deleteRefund' }),
      ),
    );
  });

  it('calls captureError with restoreRefund action when a refund restore fails', async () => {
    const restoreError = new Error('restore refund failed');
    mockRestoreRefundMutate.mockImplementation(
      (_data: unknown, opts?: { onError?: (e: unknown) => void }) => {
        opts?.onError?.(restoreError);
      },
    );

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expense-refund-toggle-exp-1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('refund-delete-ref-1'));
    });

    const latestUndoCall = MockUndoToast.mock.calls[MockUndoToast.mock.calls.length - 1];
    await act(async () => {
      latestUndoCall[0]?.onUndo?.();
    });

    await waitFor(() =>
      expect(mockCaptureError).toHaveBeenCalledWith(
        restoreError,
        expect.objectContaining({ screen: 'ExpenseListScreen', action: 'restoreRefund' }),
      ),
    );
  });

  it('shows refund actions on a refunded item instead of the expense', async () => {
    const itemRefund = { ...MOCK_REFUND, id: 'item-ref', expenseItemId: 'item-1' };
    const item: ExpenseItem = {
      ...MOCK_ITEM,
      amount: 20,
      date: '2024-01-10',
      refunds: [itemRefund],
      refundedAmount: 5,
      netAmount: 15,
    };
    setExpenses([{
      ...MOCK_EXPENSE,
      amount: 20,
      refunds: [itemRefund],
      refundedAmount: 5,
      netAmount: 15,
      items: [item],
    }]);

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });

    expect(screen.queryByTestId('refund-row-item-ref')).toBeNull();
    const summary = screen.getByTestId('item-refund-toggle-item-1');
    expect(summary).toHaveTextContent('LabelRefundSummarySingle');
    expect(summary.props.accessibilityState?.expanded).toBe(false);
    expect(screen.queryByTestId('item-refunded-item-1')).toBeNull();

    await act(async () => {
      fireEvent.press(summary);
    });

    expect(screen.getByTestId('refund-row-item-ref')).toBeTruthy();
    expect(screen.getByTestId('item-refund-toggle-item-1').props.accessibilityState?.expanded).toBe(true);
    expect(screen.queryByTestId('refund-add-exp-1')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByTestId('item-refund-add-item-1'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('RefundForm', {
      categoryId: 'cat-1',
      month: '2024-01',
      expenseId: 'exp-1',
      expenseItemId: 'item-1',
      expenseItemName: 'Coffee',
      expenseAmount: 20,
      refundedAmount: 5,
      expenseDate: '2024-01-15',
    });
  });

  it('offers a compact add-refund action for an item without refunds and no empty hint', async () => {
    setExpenses([MOCK_EXPENSE_WITH_ITEMS]);

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });

    expect(screen.queryByTestId('item-refund-toggle-item-1')).toBeNull();
    expect(screen.queryByTestId('item-refunds-empty-item-1')).toBeNull();
    expect(screen.queryByText('LabelNoRefunds')).toBeNull();
    expect(screen.getByTestId('item-refund-add-item-1')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId('item-refund-add-item-1'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('RefundForm', {
      categoryId: 'cat-1',
      month: '2024-01',
      expenseId: 'exp-1',
      expenseItemId: 'item-1',
      expenseItemName: 'Coffee',
      expenseAmount: 5,
      refundedAmount: 0,
      expenseDate: '2024-01-15',
    });
  });

  it('continues the item timeline through an expanded refund block', async () => {
    const itemRefund = { ...MOCK_REFUND, id: 'item-ref', expenseItemId: 'item-1' };
    const item: ExpenseItem = {
      ...MOCK_ITEM,
      amount: 20,
      refunds: [itemRefund],
      refundedAmount: 5,
      netAmount: 15,
    };
    setExpenses([{
      ...MOCK_EXPENSE,
      amount: 20,
      refunds: [itemRefund],
      refundedAmount: 5,
      netAmount: 15,
      items: [item],
    }]);

    await act(async () => {
      render(<ExpenseListScreen navigation={mockNavigation} route={mockRoute} />);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('expand-exp-1'));
    });

    const itemBottom = () => StyleSheet.flatten(
      screen.getByTestId('item-timeline-bottom-item-1').props.style,
    ).backgroundColor;
    expect(itemBottom()).toBe('transparent');

    await act(async () => {
      fireEvent.press(screen.getByTestId('item-refund-toggle-item-1'));
    });

    expect(screen.getByTestId('item-refund-rail-item-1')).toBeTruthy();
    expect(itemBottom()).not.toBe('transparent');
  });
});
