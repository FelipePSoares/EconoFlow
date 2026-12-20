import React, { useRef, useState } from 'react';
import {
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
import { useProjectStore } from '../../store/projectStore';
import {
  useCompanyInvoice,
  useDeleteCompanyInvoice,
  useMarkCompanyInvoicePaid,
  useReverseCompanyInvoicePayment,
} from '../../hooks/useCompanyInvoices';
import { useAuroraSkin } from '../../theme/useAuroraSkin';
import { useAppTheme } from '../../theme/useAppTheme';
import { GlassScreen } from '../../components/common/GlassScreen';
import { GlassCard } from '../../components/common/GlassCard';
import { LoadingIndicator } from '../../components/common/LoadingIndicator';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { AuroraPrimaryButton } from '../../components/auth/AuroraPrimaryButton';
import { getCurrencySymbol } from '../../utils/currency';
import { formatAmount } from '../../utils/format';
import { companyInvoiceStatusKey } from '../../utils/companyInvoice';
import { firstApiErrorMessage } from '../../utils/apiErrors';
import { captureError } from '../../monitoring/sentry';

type Props = NativeStackScreenProps<OverviewStackParamList, 'CompanyInvoiceDetail'>;
type ConfirmAction = 'reverse' | 'delete' | null;
type BusyAction = 'pay' | 'reverse' | 'delete' | null;

export const CompanyInvoiceDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { colors, customColors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { selectedProject, currency } = useProjectStore();

  const projectId = selectedProject?.project.id ?? '';
  const { invoiceId } = route.params;
  const canEdit = selectedProject?.role !== 'Viewer';
  const sym = getCurrencySymbol(currency);

  const {
    data: invoice,
    isLoading,
    isError,
    refetch,
  } = useCompanyInvoice(projectId, invoiceId);
  const pay = useMarkCompanyInvoicePaid(projectId);
  const reverse = useReverseCompanyInvoicePayment(projectId);
  const remove = useDeleteCompanyInvoice(projectId);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const busyRef = useRef(false);

  const runAction = async (kind: Exclude<BusyAction, null>, action: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      captureError(err, {
        screen: 'CompanyInvoiceDetailScreen',
        action:
          kind === 'pay' ? 'markAsPaid' : kind === 'reverse' ? 'reversePayment' : 'deleteInvoice',
      });
      setError(firstApiErrorMessage(err) ?? t('ErrorGeneric'));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const handleMarkPaid = () => runAction('pay', () => pay.mutateAsync(invoiceId));

  const handleReverseConfirmed = () => {
    setConfirm(null);
    return runAction('reverse', () => reverse.mutateAsync(invoiceId));
  };

  const handleDeleteConfirmed = () => {
    setConfirm(null);
    return runAction('delete', async () => {
      await remove.mutateAsync(invoiceId);
      navigation.goBack();
    });
  };

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <TouchableOpacity
        testID="company-invoice-detail-back"
        accessibilityRole="button"
        accessibilityLabel={t('AccessibilityBack')}
        onPress={() => navigation.goBack()}
        style={[styles.headerBtn, { borderColor: ink2 + '44' }]}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons name="arrow-left" size={22} color={ink} />
      </TouchableOpacity>
      <Text style={[styles.headerTitle, { color: ink }]} numberOfLines={1}>
        {invoice?.name ?? t('CompanyInvoice')}
      </Text>
      <View style={styles.headerBtn} />
    </View>
  );

  if (isLoading && !invoice) {
    return (
      <GlassScreen dark={dark}>
        <LoadingIndicator />
      </GlassScreen>
    );
  }

  if (!invoice) {
    return (
      <GlassScreen dark={dark}>
        {header}
        <ErrorBanner
          visible={isError}
          message={t('ErrorGeneric')}
          onDismiss={() => refetch()}
          onRetry={() => refetch()}
        />
      </GlassScreen>
    );
  }

  const statusColor =
    invoice.status === 'Paid'
      ? customColors.success
      : invoice.status === 'Overdue'
        ? colors.error
        : colors.primary;

  return (
    <GlassScreen dark={dark}>
      {header}

      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        <ErrorBanner
          visible={!!error}
          message={error ?? undefined}
          onDismiss={() => setError(null)}
        />

        <GlassCard dark={dark} radius={24} style={styles.card}>
          <View style={styles.cardInner}>
            <View style={styles.topRow}>
              <Text style={[styles.invoiceName, { color: ink }]}>{invoice.name}</Text>
              <View style={[styles.statusPill, { backgroundColor: statusColor + '22' }]}>
                <Text
                  testID="company-invoice-detail-status"
                  style={[styles.statusText, { color: statusColor }]}
                >
                  {t(companyInvoiceStatusKey(invoice.status))}
                </Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: ink2 + '22' }]} />

            <Text style={[styles.fieldLabel, { color: ink2 }]}>{t('CompanyInvoiceClient')}</Text>
            <Text
              testID="company-invoice-detail-client"
              style={[styles.fieldValue, { color: ink }]}
            >
              {invoice.clientName?.trim() ? invoice.clientName : t('CompanyInvoiceNoClient')}
            </Text>

            <Text style={[styles.fieldLabel, { color: ink2 }]}>{t('CompanyInvoiceAmount')}</Text>
            <Text
              testID="company-invoice-detail-amount"
              style={[styles.amountValue, { color: ink }]}
            >
              {sym} {formatAmount(invoice.amount, i18n.language)}
            </Text>

            <Text
              testID="company-invoice-detail-invoice-date"
              style={[styles.fieldValue, { color: ink }]}
            >
              {t('CompanyInvoiceInvoiceDate')}: {invoice.invoiceDate}
            </Text>

            {invoice.dueDate ? (
              <Text
                testID="company-invoice-detail-due-date"
                style={[
                  styles.fieldValue,
                  { color: invoice.status === 'Overdue' ? colors.error : ink },
                ]}
              >
                {t('CompanyInvoiceDueDate')}: {invoice.dueDate}
              </Text>
            ) : (
              <Text
                testID="company-invoice-detail-due-date"
                style={[styles.fieldValue, { color: ink2 }]}
              >
                {t('CompanyInvoiceNoDueDate')}
              </Text>
            )}

            {invoice.isPaid && invoice.receivedDate ? (
              <Text
                testID="company-invoice-detail-received-date"
                style={[styles.fieldValue, { color: customColors.success }]}
              >
                {t('CompanyInvoiceReceivedDate')}: {invoice.receivedDate}
              </Text>
            ) : null}
          </View>
        </GlassCard>

        {canEdit && !invoice.isPaid && (
          <View style={styles.actions}>
            <AuroraPrimaryButton
              testID="company-invoice-mark-paid"
              label={t('ButtonMarkAsPaid')}
              onPress={handleMarkPaid}
              loading={busy === 'pay' || pay.isPending}
              disabled={busy !== null}
              icon="check-circle-outline"
            />
            <View style={styles.secondaryRow}>
              <TouchableOpacity
                testID="company-invoice-edit"
                accessibilityRole="button"
                onPress={() =>
                  navigation.navigate('CompanyInvoiceForm', {
                    invoiceId: invoice.id,
                    initialValues: {
                      name: invoice.name,
                      amount: invoice.amount,
                      clientName: invoice.clientName,
                      invoiceDate: invoice.invoiceDate,
                      dueDate: invoice.dueDate,
                    },
                  })
                }
                style={[styles.secondaryBtn, { borderColor: colors.primary + '66' }]}
                activeOpacity={0.75}
                disabled={busy !== null}
              >
                <MaterialCommunityIcons name="pencil-outline" size={17} color={colors.primary} />
                <Text style={[styles.secondaryText, { color: colors.primary }]}>
                  {t('LabelEditCompanyInvoice')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="company-invoice-delete"
                accessibilityRole="button"
                onPress={() => setConfirm('delete')}
                style={[styles.secondaryBtn, { borderColor: colors.error + '66' }]}
                activeOpacity={0.75}
                disabled={busy !== null}
              >
                <MaterialCommunityIcons name="trash-can-outline" size={17} color={colors.error} />
                <Text style={[styles.secondaryText, { color: colors.error }]}>
                  {t('LabelDeleteCompanyInvoice')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {canEdit && invoice.isPaid && (
          <View style={styles.actions}>
            <Text
              testID="company-invoice-paid-immutable-hint"
              style={[styles.hint, { color: ink2 }]}
            >
              {t('CompanyInvoicePaidImmutableHint')}
            </Text>
            <TouchableOpacity
              testID="company-invoice-reverse"
              accessibilityRole="button"
              onPress={() => setConfirm('reverse')}
              style={[styles.reverseBtn, { borderColor: colors.error + '66' }]}
              activeOpacity={0.75}
              disabled={busy !== null}
            >
              <MaterialCommunityIcons name="undo-variant" size={18} color={colors.error} />
              <Text style={[styles.secondaryText, { color: colors.error }]}>
                {t('ButtonReversePayment')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <ConfirmDialog
        visible={confirm === 'reverse'}
        title={t('CompanyInvoiceReverseConfirmTitle')}
        message={t('CompanyInvoiceReverseConfirmMessage')}
        onConfirm={handleReverseConfirmed}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        visible={confirm === 'delete'}
        title={t('CompanyInvoiceDeleteConfirmTitle')}
        message={t('CompanyInvoiceDeleteConfirmMessage')}
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setConfirm(null)}
      />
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
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '800' },
  scroll: { paddingHorizontal: 18, gap: 14 },
  card: { marginTop: 4 },
  cardInner: { padding: 20, gap: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  invoiceName: { flex: 1, fontSize: 20, fontWeight: '800' },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 12, fontWeight: '800' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 12 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 10,
  },
  fieldValue: { fontSize: 14.5, fontWeight: '600', marginTop: 2 },
  amountValue: { fontSize: 25, fontWeight: '800', marginTop: 2 },
  actions: { gap: 10 },
  secondaryRow: { flexDirection: 'row', gap: 10 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  secondaryText: { fontSize: 13.5, fontWeight: '700' },
  hint: { fontSize: 12.5, lineHeight: 18 },
  reverseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 13,
  },
});
