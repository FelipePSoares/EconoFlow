import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { CompanyInvoiceDetailScreen } from '../CompanyInvoiceDetailScreen';

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('i18next', () => ({ language: 'en' }));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: { primary: '#0f76a8', error: '#e74c3c', surface: '#fff' },
    customColors: { income: '#2ecc71', expense: '#e74c3c', success: '#2ecc71' },
  }),
}));

jest.mock('../../../components/common/GlassScreen', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassScreen: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../components/common/GlassCard', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassCard: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../components/common/LoadingIndicator', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { LoadingIndicator: () => React.createElement(Text, { testID: 'loading-indicator' }, 'loading') };
});

jest.mock('../../../components/common/ErrorBanner', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    ErrorBanner: ({ visible, message }: { visible: boolean; message?: string }) =>
      visible ? React.createElement(Text, { testID: 'error-banner' }, message ?? '') : null,
  };
});

jest.mock('../../../components/auth/AuroraPrimaryButton', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  return {
    AuroraPrimaryButton: ({
      testID, label, onPress, disabled, loading,
    }: { testID?: string; label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) =>
      React.createElement(
        View,
        { testID, onPress, disabled: disabled || loading },
        React.createElement(Text, null, label),
      ),
  };
});

jest.mock('../../../components/common/ConfirmDialog', () => {
  const React = require('react');
  const { View, TouchableOpacity, Text } = require('react-native');
  return {
    ConfirmDialog: ({
      visible, title, message, onConfirm, onCancel,
    }: { visible: boolean; title: string; message: string; onConfirm: () => void; onCancel: () => void }) =>
      visible
        ? React.createElement(
            View,
            { testID: 'confirm-dialog' },
            React.createElement(Text, { testID: 'confirm-dialog-title' }, title),
            React.createElement(Text, { testID: 'confirm-dialog-message' }, message),
            React.createElement(
              TouchableOpacity,
              { testID: 'confirm-dialog-confirm', onPress: onConfirm },
              React.createElement(Text, null, 'confirm'),
            ),
            React.createElement(
              TouchableOpacity,
              { testID: 'confirm-dialog-cancel', onPress: onCancel },
              React.createElement(Text, null, 'cancel'),
            ),
          )
        : null,
  };
});

const mockCaptureError = jest.fn();
jest.mock('../../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(),
}));

jest.mock('../../../hooks/useCompanyInvoices', () => ({
  useCompanyInvoice: jest.fn(),
  useMarkCompanyInvoicePaid: jest.fn(),
  useReverseCompanyInvoicePayment: jest.fn(),
  useDeleteCompanyInvoice: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hooks = () => jest.requireMock('../../../hooks/useCompanyInvoices') as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getProjectStore = (): jest.Mock =>
  (jest.requireMock('../../../store/projectStore') as any).useProjectStore;

const mockPayMutateAsync = jest.fn();
const mockReverseMutateAsync = jest.fn();
const mockDeleteMutateAsync = jest.fn();

const OLD_UNPAID = {
  id: 'inv-old',
  name: 'Old website',
  amount: 1200,
  clientName: 'ACME',
  invoiceDate: '2024-01-10',
  dueDate: '2024-02-10',
  isPaid: false,
  receivedDate: null,
  status: 'Overdue' as const,
};
const PAID = {
  id: 'inv-paid',
  name: 'Logo design',
  amount: 500,
  clientName: 'Beta',
  invoiceDate: '2026-05-01',
  dueDate: '2026-05-10',
  isPaid: true,
  receivedDate: '2026-05-08',
  status: 'Paid' as const,
};

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const navigation = {
  navigate: mockNavigate,
  goBack: mockGoBack,
  setOptions: jest.fn(),
} as unknown as React.ComponentProps<typeof CompanyInvoiceDetailScreen>['navigation'];
const routeFor = (invoiceId: string) =>
  ({
    key: 'CompanyInvoiceDetail',
    name: 'CompanyInvoiceDetail' as const,
    params: { invoiceId },
  }) as unknown as React.ComponentProps<typeof CompanyInvoiceDetailScreen>['route'];

const setRole = (role: 'Admin' | 'Manager' | 'Viewer') => {
  getProjectStore().mockReturnValue({
    selectedProject: {
      id: 'up-1',
      userId: 'u1',
      userName: 'Test',
      userEmail: 'test@test.com',
      accepted: true,
      role,
      project: { id: 'proj-1', name: 'Studio', preferredCurrency: 'EUR', isArchived: false, isCompany: true },
    },
    currency: 'EUR',
  });
};

const setInvoice = (invoice: unknown, extra: Record<string, unknown> = {}) => {
  hooks().useCompanyInvoice.mockReturnValue({
    data: invoice,
    isLoading: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
    ...extra,
  });
};

describe('CompanyInvoiceDetailScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hooks().useCompanyInvoice.mockReset();
    getProjectStore().mockReset();
    mockPayMutateAsync.mockReset().mockResolvedValue({});
    mockReverseMutateAsync.mockReset().mockResolvedValue({});
    mockDeleteMutateAsync.mockReset().mockResolvedValue({});
    hooks().useMarkCompanyInvoicePaid.mockReturnValue({ mutateAsync: mockPayMutateAsync, isPending: false });
    hooks().useReverseCompanyInvoicePayment.mockReturnValue({ mutateAsync: mockReverseMutateAsync, isPending: false });
    hooks().useDeleteCompanyInvoice.mockReturnValue({ mutateAsync: mockDeleteMutateAsync, isPending: false });
    setRole('Manager');
    setInvoice(OLD_UNPAID);
  });

  it('shows client, invoice date, optional due date, amount and derived status for an unpaid invoice', async () => {
    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    expect(hooks().useCompanyInvoice).toHaveBeenCalledWith('proj-1', 'inv-old');
    expect(screen.getByTestId('company-invoice-detail-status')).toHaveTextContent(
      'CompanyInvoiceStatusOverdue',
    );
    expect(screen.getByTestId('company-invoice-detail-client')).toHaveTextContent('ACME');
    expect(screen.getByTestId('company-invoice-detail-invoice-date')).toHaveTextContent(
      'CompanyInvoiceInvoiceDate: 2024-01-10',
    );
    expect(screen.getByTestId('company-invoice-detail-due-date')).toHaveTextContent(
      'CompanyInvoiceDueDate: 2024-02-10',
    );
    expect(screen.getByTestId('company-invoice-detail-amount')).toHaveTextContent(/1,200\.00/);
    expect(screen.queryByTestId('company-invoice-detail-received-date')).toBeNull();
  });

  it('shows a no-client and no-due-date text when those optional fields are absent', async () => {
    setInvoice({
      ...OLD_UNPAID,
      clientName: null,
      dueDate: null,
      status: 'Unpaid',
      invoiceDate: '2026-06-01',
    });

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    expect(screen.getByTestId('company-invoice-detail-client')).toHaveTextContent(
      'CompanyInvoiceNoClient',
    );
    expect(screen.getByTestId('company-invoice-detail-due-date')).toHaveTextContent(
      'CompanyInvoiceNoDueDate',
    );
    expect(screen.getByTestId('company-invoice-detail-status')).toHaveTextContent(
      'CompanyInvoiceStatusUnpaid',
    );
  });

  it('offers edit, mark as paid and delete for an unpaid invoice to a Manager', async () => {
    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    expect(screen.getByTestId('company-invoice-edit')).toBeTruthy();
    expect(screen.getByTestId('company-invoice-mark-paid')).toBeTruthy();
    expect(screen.getByTestId('company-invoice-delete')).toBeTruthy();
    expect(screen.queryByTestId('company-invoice-reverse')).toBeNull();
  });

  it('navigates to the invoice form with the editable initial values', async () => {
    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    await fireEvent.press(screen.getByTestId('company-invoice-edit'));

    expect(mockNavigate).toHaveBeenCalledWith('CompanyInvoiceForm', {
      invoiceId: 'inv-old',
      initialValues: {
        name: 'Old website',
        amount: 1200,
        clientName: 'ACME',
        invoiceDate: '2024-01-10',
        dueDate: '2024-02-10',
      },
    });
  });

  it('shows received date, paid status and only the reverse action for a paid invoice', async () => {
    setInvoice(PAID);

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-paid')} />,
    );

    expect(screen.getByTestId('company-invoice-detail-status')).toHaveTextContent(
      'CompanyInvoiceStatusPaid',
    );
    expect(screen.getByTestId('company-invoice-detail-received-date')).toHaveTextContent(
      'CompanyInvoiceReceivedDate: 2026-05-08',
    );
    expect(screen.getByTestId('company-invoice-reverse')).toBeTruthy();
    expect(screen.getByTestId('company-invoice-paid-immutable-hint')).toBeTruthy();
    expect(screen.queryByTestId('company-invoice-mark-paid')).toBeNull();
    expect(screen.queryByTestId('company-invoice-edit')).toBeNull();
    expect(screen.queryByTestId('company-invoice-delete')).toBeNull();
  });

  it('hides every mutation control from a Viewer', async () => {
    setRole('Viewer');

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    expect(screen.getByTestId('company-invoice-detail-client')).toBeTruthy();
    expect(screen.queryByTestId('company-invoice-mark-paid')).toBeNull();
    expect(screen.queryByTestId('company-invoice-edit')).toBeNull();
    expect(screen.queryByTestId('company-invoice-delete')).toBeNull();
    expect(screen.queryByTestId('company-invoice-reverse')).toBeNull();
  });

  it('marks the whole invoice as paid through the contract action', async () => {
    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    await fireEvent.press(screen.getByTestId('company-invoice-mark-paid'));


    await waitFor(() => {
      expect(mockPayMutateAsync).toHaveBeenCalledWith('inv-old');
    });
  });

  it('ignores a second mark-as-paid press while the first request is still in flight', async () => {
    mockPayMutateAsync.mockReturnValue(new Promise(() => undefined));

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    const button = screen.getByTestId('company-invoice-mark-paid');
    await act(async () => {
      void button.props.onPress();
      void button.props.onPress();
    });


    expect(mockPayMutateAsync).toHaveBeenCalledTimes(1);
  });

  it('shows the backend refusal message in an ErrorBanner when marking as paid fails', async () => {
    mockPayMutateAsync.mockRejectedValue({
      response: {
        data: {
          errors: { Incomes: ['This invoice can no longer be paid.'] },
        },
      },
    });

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    await fireEvent.press(screen.getByTestId('company-invoice-mark-paid'));


    await waitFor(() => {
      expect(screen.getByTestId('error-banner')).toHaveTextContent(
        'This invoice can no longer be paid.',
      );
    });
  });

  it('requires confirmation before reversing a payment', async () => {
    setInvoice(PAID);

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-paid')} />,
    );

    await fireEvent.press(screen.getByTestId('company-invoice-reverse'));
    expect(mockReverseMutateAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-dialog')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));


    await waitFor(() => {
      expect(mockReverseMutateAsync).toHaveBeenCalledWith('inv-paid');
    });
  });

  it('does not reverse a payment when the confirmation is cancelled', async () => {
    setInvoice(PAID);

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-paid')} />,
    );

    await fireEvent.press(screen.getByTestId('company-invoice-reverse'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));

    expect(mockReverseMutateAsync).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('shows the backend refusal message in an ErrorBanner when reversing fails', async () => {
    setInvoice(PAID);
    mockReverseMutateAsync.mockRejectedValue({
      response: { data: { errors: { Incomes: ['Payment reversal was refused.'] } } },
    });

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-paid')} />,
    );

    await fireEvent.press(screen.getByTestId('company-invoice-reverse'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));


    await waitFor(() => {
      expect(screen.getByTestId('error-banner')).toHaveTextContent(
        'Payment reversal was refused.',
      );
    });
  });

  it('requires confirmation before deleting an unpaid invoice and then goes back', async () => {
    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    await fireEvent.press(screen.getByTestId('company-invoice-delete'));
    expect(mockDeleteMutateAsync).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));


    await waitFor(() => {
      expect(mockDeleteMutateAsync).toHaveBeenCalledWith('inv-old');
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  it('shows the loading indicator while the invoice loads', async () => {
    setInvoice(undefined, { isLoading: true });

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    expect(screen.getByTestId('loading-indicator')).toBeTruthy();
  });

  it('shows an ErrorBanner when the invoice cannot be loaded', async () => {
    setInvoice(undefined, { isError: true, error: new Error('not found') });

    await render(
      <CompanyInvoiceDetailScreen navigation={navigation} route={routeFor('inv-old')} />,
    );

    expect(screen.getByTestId('error-banner')).toBeTruthy();
  });
});
