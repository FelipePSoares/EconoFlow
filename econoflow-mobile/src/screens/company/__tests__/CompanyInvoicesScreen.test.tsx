import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CompanyInvoicesScreen } from '../CompanyInvoicesScreen';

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
    ErrorBanner: ({ visible }: { visible: boolean }) =>
      visible ? React.createElement(Text, { testID: 'error-banner' }, 'ErrorGeneric') : null,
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
  useCompanyInvoices: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getHook = (): jest.Mock =>
  (jest.requireMock('../../../hooks/useCompanyInvoices') as any).useCompanyInvoices;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getProjectStore = (): jest.Mock =>
  (jest.requireMock('../../../store/projectStore') as any).useProjectStore;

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
const UNPAID = {
  id: 'inv-2',
  name: 'SEO retainer',
  amount: 100,
  clientName: null,
  invoiceDate: '2026-06-01',
  dueDate: null,
  isPaid: false,
  receivedDate: null,
  status: 'Unpaid' as const,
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
} as unknown as React.ComponentProps<typeof CompanyInvoicesScreen>['navigation'];
const route = {
  key: 'CompanyInvoices',
  name: 'CompanyInvoices' as const,
  params: undefined,
} as unknown as React.ComponentProps<typeof CompanyInvoicesScreen>['route'];

const setRole = (role: 'Admin' | 'Manager' | 'Viewer', isCompany = true) => {
  getProjectStore().mockReturnValue({
    selectedProject: {
      id: 'up-1',
      userId: 'u1',
      userName: 'Test',
      userEmail: 'test@test.com',
      accepted: true,
      role,
      project: { id: 'proj-1', name: 'Studio', preferredCurrency: 'EUR', isArchived: false, isCompany },
    },
    currency: 'EUR',
  });
};

const setInvoices = (invoices: unknown[]) => {
  getHook().mockReturnValue({
    data: invoices,
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
  });
};

describe('CompanyInvoicesScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getHook().mockReset();
    getProjectStore().mockReset();
    setRole('Manager');
    setInvoices([OLD_UNPAID, UNPAID, PAID]);
  });

  it('lists every unpaid invoice, including old ones, in the awaiting-payment section', async () => {
    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(screen.getByText('CompanyInvoicesAwaitingTitle')).toBeTruthy();
    expect(screen.getByTestId('company-invoice-row-inv-old')).toBeTruthy();
    expect(screen.getByTestId('company-invoice-row-inv-2')).toBeTruthy();
    expect(getHook()).toHaveBeenCalledWith('proj-1', true);
  });

  it('separates paid history from the awaiting-payment list', async () => {
    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(screen.getByText('CompanyInvoicesPaidTitle')).toBeTruthy();
    expect(screen.getByTestId('company-invoice-row-inv-paid')).toBeTruthy();
  });

  it('shows the derived status as text and the invoice details on each row', async () => {
    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(screen.getByTestId('company-invoice-status-inv-old')).toHaveTextContent(
      'CompanyInvoiceStatusOverdue',
    );
    expect(screen.getByTestId('company-invoice-status-inv-2')).toHaveTextContent(
      'CompanyInvoiceStatusUnpaid',
    );
    expect(screen.getByTestId('company-invoice-status-inv-paid')).toHaveTextContent(
      'CompanyInvoiceStatusPaid',
    );
    expect(screen.getByTestId('company-invoice-client-inv-old')).toHaveTextContent('ACME');
    expect(screen.getByTestId('company-invoice-invoice-date-inv-old')).toHaveTextContent(
      'CompanyInvoiceInvoiceDate: 2024-01-10',
    );
    expect(screen.getByTestId('company-invoice-due-inv-old')).toHaveTextContent(
      'CompanyInvoiceDueDate: 2024-02-10',
    );
    expect(screen.getByTestId('company-invoice-amount-inv-old')).toHaveTextContent(/1,200\.00/);
    expect(screen.getByTestId('company-invoice-received-inv-paid')).toHaveTextContent(
      'CompanyInvoiceReceivedDate: 2026-05-08',
    );
    expect(screen.queryByTestId('company-invoice-received-inv-old')).toBeNull();
    expect(screen.getByTestId('company-invoice-due-absent-inv-2')).toBeTruthy();
  });

  it('opens the invoice detail when a row is pressed', async () => {
    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    await fireEvent.press(screen.getByTestId('company-invoice-row-inv-old'));

    expect(mockNavigate).toHaveBeenCalledWith('CompanyInvoiceDetail', { invoiceId: 'inv-old' });
  });

  it('lets a Manager add a new invoice', async () => {
    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    await fireEvent.press(screen.getByTestId('company-invoice-add'));

    expect(mockNavigate).toHaveBeenCalledWith('CompanyInvoiceForm', {});
  });

  it('hides invoice mutation entry points from a Viewer while keeping the list readable', async () => {
    setRole('Viewer');

    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(screen.queryByTestId('company-invoice-add')).toBeNull();
    expect(screen.getByTestId('company-invoice-row-inv-old')).toBeTruthy();
  });

  it('shows the loading indicator while invoices load', async () => {
    getHook().mockReturnValue({
      data: undefined,
      isLoading: true,
      isFetching: true,
      isError: false,
      refetch: jest.fn(),
    });

    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(screen.getByTestId('loading-indicator')).toBeTruthy();
  });

  it('shows an ErrorBanner when invoices cannot be loaded', async () => {
    getHook().mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: new Error('boom'),
      refetch: jest.fn(),
    });

    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(screen.getByTestId('error-banner')).toBeTruthy();
  });

  it('shows the empty states when there are no invoices', async () => {
    setInvoices([]);

    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(screen.getByText('LabelNoAwaitingInvoices')).toBeTruthy();
    expect(screen.getByText('LabelNoPaidInvoices')).toBeTruthy();
  });

  it('does not query or list invoices for a personal project', async () => {
    setRole('Manager', false);

    await render(<CompanyInvoicesScreen navigation={navigation} route={route} />);

    expect(getHook()).toHaveBeenCalledWith('proj-1', false);
    expect(screen.getByText('CompanyInvoicesOnlyForCompany')).toBeTruthy();
    expect(screen.queryByTestId('company-invoice-row-inv-old')).toBeNull();
  });
});
