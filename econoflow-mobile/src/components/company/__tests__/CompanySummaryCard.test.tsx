import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CompanySummaryCard } from '../CompanySummaryCard';

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options && typeof options.count === 'number' ? `${key}=${options.count}` : key,
  }),
}));

jest.mock('i18next', () => ({ language: 'en' }));

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: { primary: '#0f76a8', error: '#e74c3c' },
    customColors: { income: '#2ecc71', expense: '#e74c3c', success: '#2ecc71', warning: '#f39c12' },
  }),
}));

jest.mock('../../common/GlassCard', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassCard: ({ children, ...props }: { children?: React.ReactNode }) =>
      React.createElement(View, props, children),
  };
});

jest.mock('../../common/ErrorBanner', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    ErrorBanner: ({ visible, message }: { visible: boolean; message?: string }) =>
      visible ? React.createElement(Text, { testID: 'error-banner' }, message ?? '') : null,
  };
});

jest.mock('../../../hooks/useCompanyInvoices', () => ({
  useCompanyInvoiceSummary: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getSummaryHook = (): jest.Mock =>
  (jest.requireMock('../../../hooks/useCompanyInvoices') as any).useCompanyInvoiceSummary;

const SUMMARY = {
  unpaidCount: 2,
  unpaidAmount: 1300,
  overdueCount: 1,
  overdueAmount: 300,
  paidCount: 3,
  averagePaymentDays: 14.5,
};

const setHook = (value: Record<string, unknown>) => {
  getSummaryHook().mockReturnValue({
    data: SUMMARY,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
    ...value,
  });
};

describe('CompanySummaryCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setHook({});
  });

  it('shows outstanding total and count, overdue total and count, average days and paid sample', async () => {
    await render(
      <CompanySummaryCard projectId="proj-1" currency="EUR" onPress={jest.fn()} />,
    );

    expect(screen.getByTestId('company-summary-card')).toBeTruthy();
    expect(screen.getByTestId('company-summary-outstanding-amount')).toHaveTextContent(
      /1,300\.00/,
    );
    expect(screen.getByTestId('company-summary-overdue-amount')).toHaveTextContent(/300\.00/);
    expect(screen.getByTestId('company-summary-unpaid-count')).toHaveTextContent(
      'CompanySummaryUnpaidCount=2',
    );
    expect(screen.getByTestId('company-summary-overdue-count')).toHaveTextContent(
      'CompanySummaryOverdueCount=1',
    );
    expect(screen.getByTestId('company-summary-average-days')).toHaveTextContent(
      '14.5 CompanySummaryDays',
    );
    expect(screen.getByTestId('company-summary-paid-sample')).toHaveTextContent(
      'CompanySummaryPaidSample=3',
    );
  });

  it('queries the summary for the given project', async () => {
    await render(
      <CompanySummaryCard projectId="proj-7" currency="EUR" onPress={jest.fn()} />,
    );

    expect(getSummaryHook()).toHaveBeenCalledWith('proj-7', true);
  });

  it('shows a no-paid-sample message when the average is null', async () => {
    setHook({
      data: { ...SUMMARY, paidCount: 0, averagePaymentDays: null },
    });

    await render(
      <CompanySummaryCard projectId="proj-1" currency="EUR" onPress={jest.fn()} />,
    );

    expect(screen.getByTestId('company-summary-average-days')).toHaveTextContent(
      'CompanySummaryNoPaidInvoices',
    );
    expect(screen.getByTestId('company-summary-paid-sample')).toHaveTextContent(
      'CompanySummaryPaidSample=0',
    );
  });

  it('calls onPress when the card is tapped', async () => {
    const onPress = jest.fn();
    await render(
      <CompanySummaryCard projectId="proj-1" currency="EUR" onPress={onPress} />,
    );

    await fireEvent.press(screen.getByTestId('company-summary-card'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows a loading indicator while the summary has not arrived', async () => {
    setHook({ data: undefined, isLoading: true });

    await render(
      <CompanySummaryCard projectId="proj-1" currency="EUR" onPress={jest.fn()} />,
    );

    expect(screen.getByTestId('company-summary-loading')).toBeTruthy();
  });

  it('shows an ErrorBanner when the summary query fails', async () => {
    setHook({ data: undefined, isError: true });

    await render(
      <CompanySummaryCard projectId="proj-1" currency="EUR" onPress={jest.fn()} />,
    );

    expect(screen.getByTestId('error-banner')).toBeTruthy();
  });
});
