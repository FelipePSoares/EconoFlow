import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { RefundFormScreen } from '../RefundFormScreen';
import { toDateOnly } from '../../../utils/date';

// ─── Sentry mock ──────────────────────────────────────────────────────────────

const mockCaptureError = jest.fn();
jest.mock('../../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

// ─── UI infrastructure mocks ──────────────────────────────────────────────────

let mockPickedDate = new Date(2024, 0, 10);

jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  const { TouchableOpacity } = require('react-native');
  return {
    __esModule: true,
    default: ({ onChange }: { onChange: (event: unknown, date?: Date) => void }) =>
      React.createElement(TouchableOpacity, {
        testID: 'mock-date-picker-day',
        onPress: () => onChange({ type: 'set' }, mockPickedDate),
      }),
  };
});

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${Object.values(params).join(' ')}` : key,
  }),
}));

jest.mock('react-native-paper', () => {
  const React = require('react');
  const { Text, TextInput, TouchableOpacity } = require('react-native');
  return {
    Button: ({
      children,
      onPress,
      testID,
      disabled,
    }: {
      children?: React.ReactNode;
      onPress?: () => void;
      testID?: string;
      disabled?: boolean;
    }) =>
      React.createElement(
        TouchableOpacity,
        { onPress: disabled ? undefined : onPress, testID: testID ?? String(children) },
        React.createElement(Text, null, children),
      ),
    HelperText: ({ children }: { children: React.ReactNode }) =>
      React.createElement(Text, null, children),
    Text: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
      React.createElement(Text, props, children),
    TextInput: ({
      label,
      value,
      onChangeText,
      testID,
    }: {
      label?: string;
      value?: string;
      onChangeText?: (t: string) => void;
      testID?: string;
    }) =>
      React.createElement(TextInput, {
        testID: testID ?? label,
        value,
        onChangeText,
      }),
  };
});

jest.mock('../../../components/common/ErrorBanner', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    ErrorBanner: ({ visible, message }: { visible?: boolean; message?: string }) =>
      visible
        ? React.createElement(Text, { testID: 'error-banner' }, message)
        : null,
  };
});

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: {
      primary: '#0f76a8',
      error: '#e74c3c',
      onSurface: '#000000',
      onSurfaceVariant: '#666666',
    },
    customColors: { income: '#2ecc71', expense: '#e74c3c' },
  }),
}));

// ─── Store / hook mocks ───────────────────────────────────────────────────────

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(() => ({
    selectedProject: { project: { id: 'proj-1' }, role: 'Manager' },
    currency: 'EUR',
  })),
}));

const mockCreateRefundMutate = jest.fn();
const mockPatchRefundMutate = jest.fn();

jest.mock('../../../hooks/useRefunds', () => ({
  useCreateRefund: jest.fn(() => ({
    mutate: mockCreateRefundMutate,
    isPending: false,
  })),
  usePatchRefund: jest.fn(() => ({
    mutate: mockPatchRefundMutate,
    isPending: false,
  })),
}));

// ─── Navigation mock ──────────────────────────────────────────────────────────

const mockGoBack = jest.fn();
const mockNavigation = {
  goBack: mockGoBack,
} as unknown as React.ComponentProps<typeof RefundFormScreen>['navigation'];

const makeRoute = (overrides: Record<string, unknown> = {}) =>
  ({
    key: 'RefundForm',
    name: 'RefundForm' as const,
    params: {
      categoryId: 'cat-1',
      month: '2024-01',
      expenseId: 'exp-1',
      expenseAmount: 100,
      refundedAmount: 30,
      expenseDate: '2024-01-01',
      ...overrides,
    },
  } as unknown as React.ComponentProps<typeof RefundFormScreen>['route']);

const renderScreen = async (overrides: Record<string, unknown> = {}) => {
  await act(async () => {
    render(<RefundFormScreen navigation={mockNavigation} route={makeRoute(overrides)} />);
  });
};

const fillValidFields = async (name = 'Returned shoes', amount = '25') => {
  await act(async () => {
    fireEvent.changeText(screen.getByTestId('refund-name'), name);
    fireEvent.changeText(screen.getByTestId('refund-amount'), amount);
  });
};

const submit = async () => {
  await act(async () => {
    fireEvent.press(screen.getByTestId('refund-submit'));
  });
};

beforeEach(() => {
  mockPickedDate = new Date(2024, 0, 10);
  mockCreateRefundMutate.mockReset();
  mockPatchRefundMutate.mockReset();
  mockGoBack.mockReset();
  mockCaptureError.mockReset();
});

describe('RefundFormScreen — fields and remaining refundable hint', () => {
  it('shows the remaining refundable amount when creating a refund', async () => {
    await renderScreen();

    expect(screen.getByTestId('refund-remaining-hint')).toHaveTextContent(
      /LabelRefundRemaining.*70/,
    );
  });

  it('adds the edited refund back to the remaining refundable hint', async () => {
    await renderScreen({
      refundId: 'ref-1',
      initialValues: { name: 'Shoes', amount: 20, date: '2024-01-05' },
    });

    expect(screen.getByTestId('refund-remaining-hint')).toHaveTextContent(
      /LabelRefundRemaining.*90/,
    );
    expect(screen.getByTestId('refund-name').props.value).toBe('Shoes');
    expect(screen.getByTestId('refund-amount').props.value).toBe('20');
  });

  it('uses the edit title when an existing refund is being edited', async () => {
    await renderScreen({
      refundId: 'ref-1',
      initialValues: { name: 'Shoes', amount: 20, date: '2024-01-05' },
    });

    expect(screen.getByText('LabelEditRefund')).toBeTruthy();
  });
});

describe('RefundFormScreen — submission', () => {
  it('sends the item target and limits the refund to that item', async () => {
    mockCreateRefundMutate.mockImplementation((_data, opts?: { onSuccess?: () => void }) => {
      opts?.onSuccess?.();
    });
    await renderScreen({
      expenseItemId: 'item-1',
      expenseItemName: 'Coffee',
      expenseAmount: 20,
      refundedAmount: 5,
      expenseDate: '2024-01-15',
    });

    expect(screen.getByTestId('refund-target-hint')).toHaveTextContent(/Coffee/);
    expect(screen.getByTestId('refund-remaining-hint')).toHaveTextContent(/15/);

    await fillValidFields('Returned coffee', '16');
    await submit();
    expect(screen.getByText('ValidationRefundExceedsRemaining')).toBeTruthy();
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();

    await fillValidFields('Returned coffee', '10');
    await submit();
    expect(mockCreateRefundMutate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10, expenseItemId: 'item-1' }),
      expect.any(Object)
    );
  });

  it('creates a valid refund and navigates back on success', async () => {
    mockCreateRefundMutate.mockImplementation(
      (_data: unknown, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.(),
    );
    await renderScreen();
    await fillValidFields('Returned shoes', '25');
    await submit();

    await waitFor(() =>
      expect(mockCreateRefundMutate).toHaveBeenCalledWith(
        { name: 'Returned shoes', amount: 25, date: toDateOnly(new Date()) },
        expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
      ),
    );
    expect(mockPatchRefundMutate).not.toHaveBeenCalled();
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
  });

  it('allows refunding exactly the remaining refundable amount', async () => {
    await renderScreen();
    await fillValidFields('Returned shoes', '70');
    await submit();

    await waitFor(() =>
      expect(mockCreateRefundMutate).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 70 }),
        expect.anything(),
      ),
    );
  });

  it('submits an edited refund as a JSON Patch', async () => {
    mockPatchRefundMutate.mockImplementation(
      (_ops: unknown, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.(),
    );
    await renderScreen({
      refundId: 'ref-1',
      initialValues: { name: 'Shoes', amount: 20, date: '2024-01-05' },
    });
    await fillValidFields('Shoes returned', '25');
    await submit();

    await waitFor(() =>
      expect(mockPatchRefundMutate).toHaveBeenCalledWith(
        [
          { op: 'replace', path: '/name', value: 'Shoes returned' },
          { op: 'replace', path: '/amount', value: 25 },
          { op: 'replace', path: '/date', value: '2024-01-05' },
        ],
        expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
      ),
    );
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
  });
});

describe('RefundFormScreen — client-side validation', () => {
  it('requires a refund name and does not submit without one', async () => {
    await renderScreen();
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('refund-amount'), '25');
    });
    await submit();

    await waitFor(() => expect(screen.getByText('RequiredField')).toBeTruthy());
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();
  });

  it('rejects a zero or negative amount', async () => {
    await renderScreen();
    await fillValidFields('Returned shoes', '0');
    await submit();

    await waitFor(() =>
      expect(screen.getByText('ValidationRefundAmountPositive')).toBeTruthy(),
    );
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();
  });

  it('rejects an amount above the remaining refundable amount', async () => {
    await renderScreen();
    await fillValidFields('Returned shoes', '80');
    await submit();

    await waitFor(() =>
      expect(screen.getByText('ValidationRefundExceedsRemaining')).toBeTruthy(),
    );
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();
  });

  it('rejects a refund name longer than 150 characters', async () => {
    await renderScreen();
    await fillValidFields('x'.repeat(151), '25');
    await submit();

    await waitFor(() =>
      expect(screen.getByText('ValidationRefundNameMaxLength')).toBeTruthy(),
    );
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();
  });

  it('rejects a refund date before the expense date', async () => {
    mockPickedDate = new Date(2023, 0, 1);
    await renderScreen();
    await fillValidFields('Returned shoes', '25');
    await act(async () => {
      fireEvent.press(screen.getByTestId('refund-date-button'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('mock-date-picker-day'));
    });
    await submit();

    await waitFor(() =>
      expect(screen.getByText('ValidationRefundDateBeforeExpense')).toBeTruthy(),
    );
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();
  });

  it('rejects a refund date in the future', async () => {
    mockPickedDate = new Date(2099, 0, 1);
    await renderScreen();
    await fillValidFields('Returned shoes', '25');
    await act(async () => {
      fireEvent.press(screen.getByTestId('refund-date-button'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('mock-date-picker-day'));
    });
    await submit();

    await waitFor(() =>
      expect(screen.getByText('ValidationRefundDateInFuture')).toBeTruthy(),
    );
    expect(mockCreateRefundMutate).not.toHaveBeenCalled();
  });
});

describe('RefundFormScreen — API errors', () => {
  it('shows the generic ErrorBanner and captures the create failure', async () => {
    const error = new Error('network error');
    mockCreateRefundMutate.mockImplementation(
      (_data: unknown, opts?: { onError?: (e: unknown) => void }) => opts?.onError?.(error),
    );
    await renderScreen();
    await fillValidFields();
    await submit();

    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('ErrorGeneric'));
    expect(mockCaptureError).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ screen: 'RefundFormScreen', action: 'createRefund' }),
    );
  });

  it('shows the generic ErrorBanner and captures the update failure', async () => {
    const error = new Error('network error');
    mockPatchRefundMutate.mockImplementation(
      (_ops: unknown, opts?: { onError?: (e: unknown) => void }) => opts?.onError?.(error),
    );
    await renderScreen({
      refundId: 'ref-1',
      initialValues: { name: 'Shoes', amount: 20, date: '2024-01-05' },
    });
    await submit();

    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('ErrorGeneric'));
    expect(mockCaptureError).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ screen: 'RefundFormScreen', action: 'updateRefund' }),
    );
  });

  it('maps API field errors to fields and shows unmapped errors in the ErrorBanner', async () => {
    const error = {
      response: {
        data: {
          errors: {
            name: ['Name is invalid'],
            amount: ['Refund exceeds expense amount'],
            date: ['Refund date is invalid'],
            other: ['Unexpected failure'],
          },
        },
      },
    };
    mockCreateRefundMutate.mockImplementation(
      (_data: unknown, opts?: { onError?: (e: unknown) => void }) => opts?.onError?.(error),
    );
    await renderScreen();
    await fillValidFields();
    await submit();

    await waitFor(() => expect(screen.getByText('Name is invalid')).toBeTruthy());
    expect(screen.getByText('Refund exceeds expense amount')).toBeTruthy();
    expect(screen.getByText('Refund date is invalid')).toBeTruthy();
    expect(screen.getByTestId('error-banner')).toHaveTextContent('Unexpected failure');
  });
});
