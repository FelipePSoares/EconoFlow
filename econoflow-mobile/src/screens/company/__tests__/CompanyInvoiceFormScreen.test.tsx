import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { CompanyInvoiceFormScreen } from '../CompanyInvoiceFormScreen';
import { toDateOnly } from '../../../utils/date';

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { __esModule: true, default: (props: Record<string, unknown>) => React.createElement(View, props) };
});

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

const mockCaptureError = jest.fn();
jest.mock('../../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(() => ({
    selectedProject: {
      id: 'up-1',
      userId: 'u1',
      userName: 'Test',
      userEmail: 'test@test.com',
      accepted: true,
      role: 'Manager',
      project: { id: 'proj-1', name: 'Studio', preferredCurrency: 'EUR', isArchived: false, isCompany: true },
    },
    currency: 'EUR',
  })),
}));

jest.mock('../../../hooks/useCompanyInvoices', () => ({
  useCreateCompanyInvoice: jest.fn(),
  useUpdateCompanyInvoice: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hooks = () => jest.requireMock('../../../hooks/useCompanyInvoices') as any;

const mockCreateMutateAsync = jest.fn();
const mockUpdateMutateAsync = jest.fn();

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const navigation = {
  goBack: mockGoBack,
  navigate: mockNavigate,
} as unknown as React.ComponentProps<typeof CompanyInvoiceFormScreen>['navigation'];

const routeFor = (params: Record<string, unknown>) =>
  ({
    key: 'CompanyInvoiceForm',
    name: 'CompanyInvoiceForm' as const,
    params,
  }) as unknown as React.ComponentProps<typeof CompanyInvoiceFormScreen>['route'];

describe('CompanyInvoiceFormScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hooks().useCreateCompanyInvoice.mockReset();
    hooks().useUpdateCompanyInvoice.mockReset();
    mockCreateMutateAsync.mockReset().mockResolvedValue({ id: 'inv-new' });
    mockUpdateMutateAsync.mockReset().mockResolvedValue({ id: 'inv-1' });
    hooks().useCreateCompanyInvoice.mockReturnValue({ mutateAsync: mockCreateMutateAsync, isPending: false });
    hooks().useUpdateCompanyInvoice.mockReturnValue({ mutateAsync: mockUpdateMutateAsync, isPending: false });
  });

  const fillRequired = async (name = 'Website redesign', amount = '1200') => {
    await fireEvent.changeText(screen.getByTestId('company-invoice-name'), name);
    await fireEvent.changeText(screen.getByTestId('company-invoice-amount'), amount);
  };

  it('creates an unpaid invoice with the editable fields and no received date', async () => {
    const today = toDateOnly(new Date());
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired();
    await fireEvent.changeText(screen.getByTestId('company-invoice-client'), 'ACME');
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith({
        name: 'Website redesign',
        amount: 1200,
        clientName: 'ACME',
        invoiceDate: today,
        dueDate: null,
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
    expect(mockUpdateMutateAsync).not.toHaveBeenCalled();
    expect(screen.queryByText('CompanyInvoiceReceivedDate')).toBeNull();
  });

  it('sends null for an empty optional client name', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired('Consulting', '250.5');
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ clientName: null, amount: 250.5 }),
      );
    });
  });

  it('prefills and updates an unpaid invoice', async () => {
    const initialValues = {
      name: 'Old website',
      amount: 1200,
      clientName: 'ACME',
      invoiceDate: '2025-01-10',
      dueDate: '2025-02-10',
    };
    await render(
      <CompanyInvoiceFormScreen
        navigation={navigation}
        route={routeFor({ invoiceId: 'inv-old', initialValues })}
      />,
    );

    expect(screen.getByTestId('company-invoice-name').props.value).toBe('Old website');
    expect(screen.getByTestId('company-invoice-amount').props.value).toBe('1200');
    expect(screen.getByTestId('company-invoice-client').props.value).toBe('ACME');

    await fireEvent.changeText(screen.getByTestId('company-invoice-amount'), '1500');
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    await waitFor(() => {
      expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
        invoiceId: 'inv-old',
        data: {
          name: 'Old website',
          amount: 1500,
          clientName: 'ACME',
          invoiceDate: '2025-01-10',
          dueDate: '2025-02-10',
        },
      });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it('shows an ErrorBanner and does not submit when the name is missing', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fireEvent.changeText(screen.getByTestId('company-invoice-amount'), '100');
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    expect(screen.getByTestId('error-banner')).toHaveTextContent('RequiredField');
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it('shows an ErrorBanner and does not submit for a non-positive amount', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired('Website redesign', '0');
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    expect(screen.getByTestId('error-banner')).toHaveTextContent(
      'ValidationInvoiceAmountPositive',
    );
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it('shows an ErrorBanner when the client name exceeds the backend limit', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired();
    await fireEvent.changeText(screen.getByTestId('company-invoice-client'), 'a'.repeat(151));
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    expect(screen.getByTestId('error-banner')).toHaveTextContent(
      'ValidationInvoiceClientMaxLength',
    );
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it('picks an optional due date and clears it again', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired();
    const due = new Date();
    due.setDate(due.getDate() + 5);

    await fireEvent.press(screen.getByTestId('company-invoice-due-date-button'));
    await fireEvent(screen.getByTestId('company-invoice-due-date-picker'), 'change', {}, due);
    expect(screen.getByTestId('company-invoice-due-date-button')).toHaveTextContent(
      toDateOnly(due),
    );

    await fireEvent.press(screen.getByTestId('company-invoice-due-date-clear'));
    expect(screen.getByTestId('company-invoice-due-date-button')).toHaveTextContent(
      'ButtonSetDueDate',
    );

    await fireEvent.press(screen.getByTestId('company-invoice-save'));

    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ dueDate: null }),
      );
    });
  });

  it('shows an ErrorBanner when the due date is before the invoice date', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired();
    await fireEvent.press(screen.getByTestId('company-invoice-date-button'));
    await fireEvent(
      screen.getByTestId('company-invoice-date-picker'),
      'change',
      {},
      new Date(2025, 5, 10),
    );
    await fireEvent.press(screen.getByTestId('company-invoice-due-date-button'));
    await fireEvent(
      screen.getByTestId('company-invoice-due-date-picker'),
      'change',
      {},
      new Date(2025, 5, 1),
    );
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    expect(screen.getByTestId('error-banner')).toHaveTextContent(
      'ValidationInvoiceDueBeforeInvoice',
    );
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it('shows an ErrorBanner when the invoice date is in the future', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired();
    const future = new Date();
    future.setDate(future.getDate() + 2);
    await fireEvent.press(screen.getByTestId('company-invoice-date-button'));
    await fireEvent(screen.getByTestId('company-invoice-date-picker'), 'change', {}, future);
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    expect(screen.getByTestId('error-banner')).toHaveTextContent(
      'ValidationInvoiceDateInFuture',
    );
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it('shows the backend error message in an ErrorBanner when saving fails', async () => {
    mockCreateMutateAsync.mockRejectedValue({
      response: { data: { errors: { InvoiceDate: ['The invoice date is invalid.'] } } },
    });

    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired();
    await fireEvent.press(screen.getByTestId('company-invoice-save'));


    await waitFor(() => {
      expect(screen.getByTestId('error-banner')).toHaveTextContent(
        'The invoice date is invalid.',
      );
    });
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('ignores a second save press while the first save is still in flight', async () => {
    mockCreateMutateAsync.mockReturnValue(new Promise(() => undefined));

    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fillRequired();
    const button = screen.getByTestId('company-invoice-save');
    await act(async () => {
      void button.props.onPress();
      void button.props.onPress();
    });


    expect(mockCreateMutateAsync).toHaveBeenCalledTimes(1);
  });

  it('goes back when cancel is pressed', async () => {
    await render(<CompanyInvoiceFormScreen navigation={navigation} route={routeFor({})} />);

    await fireEvent.press(screen.getByTestId('company-invoice-cancel'));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
