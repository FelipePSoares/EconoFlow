import React, { useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { OverviewStackParamList } from '../../navigation/OverviewStackNavigator';
import type { CompanyInvoice } from '../../api/types';
import { useProjectStore } from '../../store/projectStore';
import { useCompanyInvoices } from '../../hooks/useCompanyInvoices';
import { useAuroraSkin } from '../../theme/useAuroraSkin';
import { useAppTheme } from '../../theme/useAppTheme';
import { GlassScreen } from '../../components/common/GlassScreen';
import { GlassCard } from '../../components/common/GlassCard';
import { LoadingIndicator } from '../../components/common/LoadingIndicator';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { getCurrencySymbol } from '../../utils/currency';
import { formatAmount } from '../../utils/format';
import { companyInvoiceStatusKey } from '../../utils/companyInvoice';

type Props = NativeStackScreenProps<OverviewStackParamList, 'CompanyInvoices'>;

export const CompanyInvoicesScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { colors, customColors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { selectedProject, currency } = useProjectStore();

  const projectId = selectedProject?.project.id ?? '';
  const isCompany = selectedProject?.project.isCompany === true;
  const canEdit = selectedProject?.role !== 'Viewer';
  const sym = getCurrencySymbol(currency);

  const [refreshing, setRefreshing] = useState(false);
  const { data, isLoading, isFetching, isError, refetch } = useCompanyInvoices(projectId, isCompany);

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const statusColor = (invoice: CompanyInvoice) => {
    if (invoice.status === 'Paid') return customColors.success;
    if (invoice.status === 'Overdue') return colors.error;
    return colors.primary;
  };

  const renderInvoice = (invoice: CompanyInvoice) => {
    const color = statusColor(invoice);
    return (
      <TouchableOpacity
        key={invoice.id}
        testID={`company-invoice-row-${invoice.id}`}
        accessibilityRole="button"
        accessibilityLabel={invoice.name}
        onPress={() => navigation.navigate('CompanyInvoiceDetail', { invoiceId: invoice.id })}
        activeOpacity={0.75}
      >
        <GlassCard dark={dark} radius={18} style={styles.rowCard}>
          <View style={styles.row}>
            <View style={styles.rowInfo}>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { color: ink }]} numberOfLines={1}>
                  {invoice.name}
                </Text>
                <View style={[styles.statusPill, { backgroundColor: color + '22' }]}>
                  <Text
                    testID={`company-invoice-status-${invoice.id}`}
                    style={[styles.statusText, { color }]}
                  >
                    {t(companyInvoiceStatusKey(invoice.status))}
                  </Text>
                </View>
              </View>

              <Text
                testID={`company-invoice-client-${invoice.id}`}
                style={[styles.meta, { color: ink2 }]}
              >
                {invoice.clientName?.trim() ? invoice.clientName : t('CompanyInvoiceNoClient')}
              </Text>

              <Text
                testID={`company-invoice-invoice-date-${invoice.id}`}
                style={[styles.meta, { color: ink2 }]}
              >
                {t('CompanyInvoiceInvoiceDate')}: {invoice.invoiceDate}
              </Text>

              {invoice.dueDate ? (
                <Text
                  testID={`company-invoice-due-${invoice.id}`}
                  style={[styles.meta, { color: invoice.status === 'Overdue' ? colors.error : ink2 }]}
                >
                  {t('CompanyInvoiceDueDate')}: {invoice.dueDate}
                </Text>
              ) : (
                <Text
                  testID={`company-invoice-due-absent-${invoice.id}`}
                  style={[styles.meta, { color: ink2 }]}
                >
                  {t('CompanyInvoiceNoDueDate')}
                </Text>
              )}

              {invoice.isPaid && invoice.receivedDate ? (
                <Text
                  testID={`company-invoice-received-${invoice.id}`}
                  style={[styles.meta, { color: customColors.success }]}
                >
                  {t('CompanyInvoiceReceivedDate')}: {invoice.receivedDate}
                </Text>
              ) : null}
            </View>

            <Text
              testID={`company-invoice-amount-${invoice.id}`}
              style={[styles.amount, { color: invoice.isPaid ? customColors.success : ink }]}
            >
              {sym} {formatAmount(invoice.amount, i18n.language)}
            </Text>
          </View>
        </GlassCard>
      </TouchableOpacity>
    );
  };

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <TouchableOpacity
        testID="company-invoices-back"
        accessibilityRole="button"
        accessibilityLabel={t('AccessibilityBack')}
        onPress={() => navigation.goBack()}
        style={[styles.headerBtn, { borderColor: ink2 + '44' }]}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons name="arrow-left" size={22} color={ink} />
      </TouchableOpacity>

      <Text style={[styles.headerTitle, { color: ink }]} numberOfLines={1}>
        {t('CompanyInvoices')}
      </Text>

      {canEdit && isCompany ? (
        <TouchableOpacity
          testID="company-invoice-add"
          accessibilityRole="button"
          accessibilityLabel={t('ButtonNewCompanyInvoice')}
          onPress={() => navigation.navigate('CompanyInvoiceForm', {})}
          style={[styles.headerBtn, { borderColor: colors.primary + '66' }]}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons name="plus" size={24} color={colors.primary} />
        </TouchableOpacity>
      ) : (
        <View style={styles.headerBtn} />
      )}
    </View>
  );

  if (!isCompany) {
    return (
      <GlassScreen dark={dark}>
        {header}
        <View style={styles.emptyWrap}>
          <MaterialCommunityIcons name="office-building-outline" size={44} color={ink2} />
          <Text testID="company-invoices-not-company" style={[styles.emptyText, { color: ink2 }]}>
            {t('CompanyInvoicesOnlyForCompany')}
          </Text>
        </View>
      </GlassScreen>
    );
  }

  if (isLoading && !data) {
    return (
      <GlassScreen dark={dark}>
        <LoadingIndicator />
      </GlassScreen>
    );
  }

  const invoices = data ?? [];
  const awaiting = invoices.filter((invoice) => !invoice.isPaid);
  const paid = invoices.filter((invoice) => invoice.isPaid);
  const awaitingTotal = awaiting.reduce((sum, invoice) => sum + invoice.amount, 0);

  return (
    <GlassScreen dark={dark}>
      {header}

      <ScrollView
        style={[styles.fill, { opacity: isFetching && !!data ? 0.6 : 1 }]}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ink2} />
        }
      >
        <ErrorBanner
          visible={isError}
          message={t('ErrorGeneric')}
          onDismiss={() => refetch()}
          onRetry={() => refetch()}
        />

        <GlassCard dark={dark} radius={22} style={styles.ledgerCard}>
          <View style={styles.ledgerInner}>
            <Text style={[styles.ledgerLabel, { color: ink2 }]}>
              {t('CompanyInvoicesOutstanding')}
            </Text>
            <Text testID="company-invoices-outstanding-amount" style={[styles.ledgerAmount, { color: ink }]}>
              {sym} {formatAmount(awaitingTotal, i18n.language)}
            </Text>
            <View style={styles.ledgerCounts}>
              <Text testID="company-invoices-unpaid-count" style={[styles.ledgerCount, { color: ink2 }]}>
                {t('CompanyInvoicesUnpaidCount', { count: awaiting.length })}
              </Text>
              <Text testID="company-invoices-paid-count" style={[styles.ledgerCount, { color: ink2 }]}>
                {t('CompanyInvoicesPaidCount', { count: paid.length })}
              </Text>
            </View>
          </View>
        </GlassCard>

        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: ink }]}>
            {t('CompanyInvoicesAwaitingTitle')}
          </Text>
          <Text style={[styles.sectionCount, { color: ink2 }]}>
            {t('CompanyInvoicesCount', { count: awaiting.length })}
          </Text>
        </View>

        {awaiting.length === 0 ? (
          <Text testID="company-invoices-awaiting-empty" style={[styles.emptyText, { color: ink2 }]}>
            {t('LabelNoAwaitingInvoices')}
          </Text>
        ) : (
          <View style={styles.list}>{awaiting.map(renderInvoice)}</View>
        )}

        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: ink }]}>
            {t('CompanyInvoicesPaidTitle')}
          </Text>
          <Text style={[styles.sectionCount, { color: ink2 }]}>
            {t('CompanyInvoicesCount', { count: paid.length })}
          </Text>
        </View>

        {paid.length === 0 ? (
          <Text testID="company-invoices-paid-empty" style={[styles.emptyText, { color: ink2 }]}>
            {t('LabelNoPaidInvoices')}
          </Text>
        ) : (
          <View style={styles.list}>{paid.map(renderInvoice)}</View>
        )}
      </ScrollView>
    </GlassScreen>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800' },
  scroll: { paddingHorizontal: 18, paddingTop: 4, gap: 10 },
  ledgerCard: { marginBottom: 4 },
  ledgerInner: { padding: 18, gap: 3 },
  ledgerLabel: { fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  ledgerAmount: { fontSize: 26, fontWeight: '800' },
  ledgerCounts: { flexDirection: 'row', gap: 16, marginTop: 4 },
  ledgerCount: { fontSize: 12, fontWeight: '600' },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 8,
    paddingHorizontal: 4,
  },
  sectionTitle: { fontSize: 15.5, fontWeight: '800' },
  sectionCount: { fontSize: 12, fontWeight: '600' },
  list: { gap: 10 },
  rowCard: {},
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14 },
  rowInfo: { flex: 1, gap: 3, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 14.5, fontWeight: '700', flexShrink: 1 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  statusText: { fontSize: 11, fontWeight: '800' },
  meta: { fontSize: 12 },
  amount: { fontSize: 14, fontWeight: '800' },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28 },
  emptyText: { fontSize: 14, textAlign: 'center', opacity: 0.8, paddingVertical: 8 },
});
