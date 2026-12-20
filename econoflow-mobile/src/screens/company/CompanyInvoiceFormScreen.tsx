import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { OverviewStackParamList } from '../../navigation/OverviewStackNavigator';
import { useProjectStore } from '../../store/projectStore';
import {
  useCreateCompanyInvoice,
  useUpdateCompanyInvoice,
} from '../../hooks/useCompanyInvoices';
import { useAuroraSkin } from '../../theme/useAuroraSkin';
import { useAppTheme } from '../../theme/useAppTheme';
import { GlassScreen } from '../../components/common/GlassScreen';
import { GlassCard } from '../../components/common/GlassCard';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { AuroraPrimaryButton } from '../../components/auth/AuroraPrimaryButton';
import { toDateOnly, fromDateOnly } from '../../utils/date';
import {
  parseInvoiceAmount,
  utcCalendarToday,
  validateCompanyInvoiceForm,
  type CompanyInvoiceValidationError,
} from '../../utils/companyInvoice';
import { firstApiErrorMessage } from '../../utils/apiErrors';
import { captureError } from '../../monitoring/sentry';

type Props = NativeStackScreenProps<OverviewStackParamList, 'CompanyInvoiceForm'>;

export const CompanyInvoiceFormScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { selectedProject } = useProjectStore();
  const projectId = selectedProject?.project.id ?? '';

  const { invoiceId, initialValues } = route.params;
  const isEdit = !!invoiceId;

  const createInvoice = useCreateCompanyInvoice(projectId);
  const updateInvoice = useUpdateCompanyInvoice(projectId);

  const [name, setName] = useState(initialValues?.name ?? '');
  const [amount, setAmount] = useState(
    initialValues?.amount !== undefined ? String(initialValues.amount) : '',
  );
  const [clientName, setClientName] = useState(initialValues?.clientName ?? '');
  const [invoiceDate, setInvoiceDate] = useState<Date>(
    initialValues?.invoiceDate ? fromDateOnly(initialValues.invoiceDate) : utcCalendarToday(),
  );
  const [dueDate, setDueDate] = useState<Date | null>(
    initialValues?.dueDate ? fromDateOnly(initialValues.dueDate) : null,
  );
  const [showInvoicePicker, setShowInvoicePicker] = useState(false);
  const [showDuePicker, setShowDuePicker] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const validationMessage = (code: CompanyInvoiceValidationError): string => {
    switch (code) {
      case 'nameRequired':
        return t('RequiredField');
      case 'amountPositive':
        return t('ValidationInvoiceAmountPositive');
      case 'clientNameTooLong':
        return t('ValidationInvoiceClientMaxLength');
      case 'invoiceDateInFuture':
        return t('ValidationInvoiceDateInFuture');
      case 'dueDateBeforeInvoiceDate':
      default:
        return t('ValidationInvoiceDueBeforeInvoice');
    }
  };

  const onSubmit = async () => {
    if (savingRef.current) return;

    const validation = validateCompanyInvoiceForm({
      name,
      amount,
      clientName,
      invoiceDate,
      dueDate,
    });
    if (validation) {
      setError(validationMessage(validation));
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    const trimmedClient = clientName.trim();
    const payload = {
      name: name.trim(),
      amount: parseInvoiceAmount(amount),
      clientName: trimmedClient ? trimmedClient : null,
      invoiceDate: toDateOnly(invoiceDate),
      dueDate: dueDate ? toDateOnly(dueDate) : null,
    };

    try {
      if (isEdit && invoiceId) {
        await updateInvoice.mutateAsync({ invoiceId, data: payload });
      } else {
        await createInvoice.mutateAsync(payload);
      }
      navigation.goBack();
    } catch (err) {
      captureError(err, {
        screen: 'CompanyInvoiceFormScreen',
        action: isEdit ? 'updateCompanyInvoice' : 'createCompanyInvoice',
      });
      setError(firstApiErrorMessage(err) ?? t('ErrorGeneric'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const inputStyle = [
    styles.input,
    { color: ink, backgroundColor: colors.surface, borderColor: ink2 + '44' },
  ];

  return (
    <GlassScreen dark={dark}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.navBar, { paddingTop: insets.top + 6 }]}>
          <TouchableOpacity
            testID="company-invoice-form-back"
            accessibilityRole="button"
            accessibilityLabel={t('AccessibilityBack')}
            style={[styles.navBtn, { borderColor: ink2 + '44' }]}
            onPress={() => navigation.goBack()}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="arrow-left" size={22} color={ink} />
          </TouchableOpacity>
          <Text style={[styles.navTitle, { color: ink }]} numberOfLines={1}>
            {isEdit ? t('LabelEditCompanyInvoice') : t('LabelAddCompanyInvoice')}
          </Text>
          <View style={styles.navBtn} />
        </View>

        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <GlassCard dark={dark} radius={24} style={styles.card}>
            <View style={styles.cardInner}>
              <Text style={[styles.hint, { color: ink2 }]}>
                {t('CompanyInvoiceFormHint')}
              </Text>

              <Text style={[styles.label, { color: ink2 }]}>{t('FieldName')}</Text>
              <TextInput
                testID="company-invoice-name"
                style={inputStyle}
                value={name}
                onChangeText={setName}
                placeholder={t('FieldName')}
                placeholderTextColor={ink2}
                autoCorrect={false}
              />

              <Text style={[styles.label, { color: ink2 }]}>{t('FieldAmount')}</Text>
              <TextInput
                testID="company-invoice-amount"
                style={inputStyle}
                value={amount}
                onChangeText={setAmount}
                placeholder={t('FieldAmount')}
                placeholderTextColor={ink2}
                keyboardType="decimal-pad"
              />

              <Text style={[styles.label, { color: ink2 }]}>{t('FieldClientName')}</Text>
              <TextInput
                testID="company-invoice-client"
                style={inputStyle}
                value={clientName}
                onChangeText={setClientName}
                placeholder={t('FieldClientName')}
                placeholderTextColor={ink2}
                autoCorrect={false}
                maxLength={151}
              />

              <Text style={[styles.label, { color: ink2 }]}>{t('FieldInvoiceDate')}</Text>
              <TouchableOpacity
                testID="company-invoice-date-button"
                accessibilityRole="button"
                style={[styles.dateBtn, { borderColor: ink2 + '44', backgroundColor: colors.surface }]}
                onPress={() => setShowInvoicePicker(true)}
              >
                <MaterialCommunityIcons name="calendar-month-outline" size={18} color={ink2} />
                <Text style={[styles.dateText, { color: ink }]}>{toDateOnly(invoiceDate)}</Text>
              </TouchableOpacity>
              {showInvoicePicker && (
                <DateTimePicker
                  testID="company-invoice-date-picker"
                  value={invoiceDate}
                  mode="date"
                  maximumDate={utcCalendarToday()}
                  onChange={(_event, selected) => {
                    setShowInvoicePicker(false);
                    if (selected) setInvoiceDate(selected);
                  }}
                />
              )}

              <Text style={[styles.label, { color: ink2 }]}>{t('FieldDueDate')}</Text>
              <View style={styles.dueRow}>
                <TouchableOpacity
                  testID="company-invoice-due-date-button"
                  accessibilityRole="button"
                  style={[
                    styles.dateBtn,
                    styles.dueDateBtn,
                    { borderColor: ink2 + '44', backgroundColor: colors.surface },
                  ]}
                  onPress={() => setShowDuePicker(true)}
                >
                  <MaterialCommunityIcons name="calendar-clock-outline" size={18} color={ink2} />
                  <Text style={[styles.dateText, { color: dueDate ? ink : ink2 }]}>
                    {dueDate ? toDateOnly(dueDate) : t('ButtonSetDueDate')}
                  </Text>
                </TouchableOpacity>
                {dueDate && (
                  <TouchableOpacity
                    testID="company-invoice-due-date-clear"
                    accessibilityRole="button"
                    accessibilityLabel={t('ButtonClearDueDate')}
                    style={[styles.clearBtn, { borderColor: ink2 + '44' }]}
                    onPress={() => setDueDate(null)}
                  >
                    <MaterialCommunityIcons name="close" size={18} color={ink2} />
                  </TouchableOpacity>
                )}
              </View>
              {showDuePicker && (
                <DateTimePicker
                  testID="company-invoice-due-date-picker"
                  value={dueDate ?? invoiceDate}
                  mode="date"
                  minimumDate={invoiceDate}
                  onChange={(_event, selected) => {
                    setShowDuePicker(false);
                    if (selected) setDueDate(selected);
                  }}
                />
              )}
            </View>
          </GlassCard>

          <ErrorBanner
            visible={!!error}
            message={error ?? undefined}
            onDismiss={() => setError(null)}
          />

          <AuroraPrimaryButton
            testID="company-invoice-save"
            label={isEdit ? t('ButtonSave') : t('ButtonAdd')}
            onPress={onSubmit}
            loading={saving || createInvoice.isPending || updateInvoice.isPending}
            disabled={saving}
            icon="check"
          />

          <TouchableOpacity
            testID="company-invoice-cancel"
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={[styles.cancelBtn, { borderColor: ink2 + '44' }]}
            activeOpacity={0.75}
          >
            <Text style={[styles.cancelText, { color: ink2 }]}>{t('ButtonCancel')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </GlassScreen>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
    flexShrink: 0,
  },
  navBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: { fontSize: 16, fontWeight: '800', flex: 1, textAlign: 'center', marginHorizontal: 8 },
  scroll: { paddingHorizontal: 20, gap: 10 },
  card: {},
  cardInner: { padding: 20 },
  hint: { fontSize: 12.5, lineHeight: 18, marginBottom: 4 },
  label: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 14,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    fontWeight: '500',
  },
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dueDateBtn: { flex: 1 },
  dateText: { fontSize: 14.5, fontWeight: '600' },
  clearBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  cancelText: { fontSize: 14, fontWeight: '700' },
});
