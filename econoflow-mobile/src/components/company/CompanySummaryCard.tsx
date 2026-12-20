import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { useCompanyInvoiceSummary } from '../../hooks/useCompanyInvoices';
import { useAuroraSkin } from '../../theme/useAuroraSkin';
import { useAppTheme } from '../../theme/useAppTheme';
import { GlassCard } from '../common/GlassCard';
import { ErrorBanner } from '../common/ErrorBanner';
import { getCurrencySymbol } from '../../utils/currency';
import { formatAmount } from '../../utils/format';
import { formatAveragePaymentDays } from '../../utils/companyInvoice';

interface Props {
  projectId: string;
  currency: string;
  onPress: () => void;
  /** Increment from the parent's pull-to-refresh to refetch this card's summary. */
  refreshKey?: number;
}

/**
 * All-time company money that has NOT been earned yet. It is intentionally a separate card
 * from the balance and earned-income figures: unpaid invoices only become income after the
 * dedicated Mark as paid action.
 */
export const CompanySummaryCard: React.FC<Props> = ({
  projectId,
  currency,
  onPress,
  refreshKey = 0,
}) => {
  const { t } = useTranslation();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { colors, customColors } = useAppTheme();
  const { data: summary, isLoading, isError, refetch } = useCompanyInvoiceSummary(
    projectId,
    !!projectId,
  );

  useEffect(() => {
    if (refreshKey > 0) {
      refetch();
    }
  }, [refreshKey, refetch]);

  const sym = getCurrencySymbol(currency);
  const amount = (value: number) => `${sym} ${formatAmount(value, i18n.language)}`;
  const average =
    summary?.averagePaymentDays === null || summary?.averagePaymentDays === undefined
      ? null
      : formatAveragePaymentDays(summary.averagePaymentDays, i18n.language);

  return (
    <View>
      {isError && (
        <ErrorBanner
          visible
          message={t('ErrorGeneric')}
          onDismiss={() => refetch()}
          onRetry={() => refetch()}
        />
      )}
      <TouchableOpacity
        testID="company-summary-card"
        accessibilityRole="button"
        accessibilityLabel={t('CompanySummaryTitle')}
        onPress={onPress}
        activeOpacity={0.8}
        style={styles.wrap}
      >
        <GlassCard dark={dark} radius={22} intensity={40} style={styles.card}>
          <View style={styles.inner}>
            <View style={styles.header}>
              <View style={[styles.iconWrap, { backgroundColor: customColors.warning + '24' }]}>
                <MaterialCommunityIcons name="file-clock-outline" size={20} color={customColors.warning} />
              </View>
              <Text style={[styles.title, { color: ink }]}>{t('CompanySummaryTitle')}</Text>
              <MaterialCommunityIcons name="chevron-right" size={20} color={ink2} />
            </View>

            {isLoading || !summary ? (
              <ActivityIndicator
                testID="company-summary-loading"
                color={colors.primary}
                style={styles.loading}
              />
            ) : (
              <>
                <View style={styles.totalsRow}>
                  <View style={styles.totalCol}>
                    <Text style={[styles.label, { color: ink2 }]}>
                      {t('CompanySummaryOutstanding')}
                    </Text>
                    <Text
                      testID="company-summary-outstanding-amount"
                      style={[styles.amount, { color: ink }]}
                    >
                      {amount(summary.unpaidAmount)}
                    </Text>
                    <Text
                      testID="company-summary-unpaid-count"
                      style={[styles.count, { color: ink2 }]}
                    >
                      {t('CompanySummaryUnpaidCount', { count: summary.unpaidCount })}
                    </Text>
                  </View>

                  <View style={styles.totalCol}>
                    <Text style={[styles.label, { color: colors.error }]}>
                      {t('CompanySummaryOverdue')}
                    </Text>
                    <Text
                      testID="company-summary-overdue-amount"
                      style={[styles.amount, { color: colors.error }]}
                    >
                      {amount(summary.overdueAmount)}
                    </Text>
                    <Text
                      testID="company-summary-overdue-count"
                      style={[styles.count, { color: ink2 }]}
                    >
                      {t('CompanySummaryOverdueCount', { count: summary.overdueCount })}
                    </Text>
                  </View>
                </View>

                <View style={[styles.averageRow, { borderTopColor: ink2 + '22' }]}>
                  <View style={styles.averageMeta}>
                    <Text style={[styles.label, { color: ink2 }]}>
                      {t('CompanySummaryAverage')}
                    </Text>
                    <Text
                      testID="company-summary-average-days"
                      style={[styles.averageValue, { color: ink }]}
                    >
                      {average === null
                        ? t('CompanySummaryNoPaidInvoices')
                        : `${average} ${t('CompanySummaryDays')}`}
                    </Text>
                  </View>
                  <Text
                    testID="company-summary-paid-sample"
                    style={[styles.count, { color: ink2 }]}
                  >
                    {t('CompanySummaryPaidSample', { count: summary.paidCount })}
                  </Text>
                </View>
              </>
            )}
          </View>
        </GlassCard>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 18, marginBottom: 14 },
  card: {},
  inner: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 15.5, fontWeight: '800' },
  loading: { paddingVertical: 20 },
  totalsRow: { flexDirection: 'row', gap: 18 },
  totalCol: { flex: 1, gap: 2 },
  label: { fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  amount: { fontSize: 19, fontWeight: '800' },
  count: { fontSize: 12, fontWeight: '600' },
  averageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 10,
  },
  averageMeta: { flex: 1, gap: 2 },
  averageValue: { fontSize: 14.5, fontWeight: '700' },
});
