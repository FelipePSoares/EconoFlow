import React, { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import DateTimePicker from '@react-native-community/datetimepicker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { OverviewStackParamList } from '../../navigation/OverviewStackNavigator';
import { useProjectStore } from '../../store/projectStore';
import { useCreateRefund, usePatchRefund } from '../../hooks/useRefunds';
import { toDateOnly, fromDateOnly } from '../../utils/date';
import { buildPatch } from '../../utils/patch';
import { extractApiErrors } from '../../utils/apiErrors';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { useAppTheme } from '../../theme/useAppTheme';
import { captureError } from '../../monitoring/sentry';
import { getCurrencySymbol } from '../../utils/currency';
import { formatAmount } from '../../utils/format';
import i18n from 'i18next';

type Props = NativeStackScreenProps<OverviewStackParamList, 'RefundForm'>;

interface FormValues {
  name: string;
  amount: string;
}

export const RefundFormScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const {
    categoryId,
    month,
    expenseId,
    expenseItemId,
    expenseItemName,
    expenseAmount,
    refundedAmount,
    expenseDate,
    refundId,
    initialValues,
  } = route.params;
  const { selectedProject, currency } = useProjectStore();
  const projectId = selectedProject?.project.id ?? '';
  const isEdit = !!refundId;
  const sym = getCurrencySymbol(currency);
  const fmt = (n: number) => formatAmount(n, i18n.language);

  // The edited refund is already counted in refundedAmount, so add it back to the limit.
  const remainingRefundable = Math.max(
    0,
    expenseAmount - refundedAmount + (isEdit ? initialValues?.amount ?? 0 : 0)
  );

  const [date, setDate] = useState<Date>(
    initialValues?.date ? fromDateOnly(initialValues.date) : new Date()
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [dateError, setDateError] = useState<string | undefined>();
  const [apiError, setApiError] = useState<string | undefined>();

  const createRefund = useCreateRefund(projectId, categoryId, expenseId, month);
  const patchRefund = usePatchRefund(projectId, categoryId, expenseId, refundId ?? '', month);

  const { control, handleSubmit, setError, formState: { errors } } = useForm<FormValues>({
    defaultValues: {
      name: initialValues?.name ?? '',
      amount: initialValues?.amount != null ? initialValues.amount.toString() : '',
    },
  });

  const handleApiError = (error: unknown) => {
    const fieldErrors = extractApiErrors(error);
    const unmapped: string[] = [];

    setDateError(undefined);
    setApiError(undefined);

    for (const [key, messages] of Object.entries(fieldErrors)) {
      const first = messages[0];
      switch (key.toLowerCase()) {
        case 'name':
          setError('name', { type: 'server', message: first });
          break;
        case 'amount':
          setError('amount', { type: 'server', message: first });
          break;
        case 'date':
          setDateError(first);
          break;
        default:
          unmapped.push(first);
      }
    }

    if (unmapped.length > 0) {
      setApiError(unmapped.join(' '));
    } else if (Object.keys(fieldErrors).length === 0) {
      setApiError(t('ErrorGeneric') ?? 'Something went wrong. Please try again.');
    }
  };

  const validateAmount = (value: string): string | true => {
    const parsed = parseFloat(String(value).replace(',', '.'));
    if (Number.isNaN(parsed) || parsed <= 0) {
      return t('ValidationRefundAmountPositive');
    }
    if (parsed > remainingRefundable) {
      return t('ValidationRefundExceedsRemaining');
    }
    return true;
  };

  const onSubmit = (values: FormValues) => {
    setDateError(undefined);
    setApiError(undefined);

    const dateStr = toDateOnly(date);
    if (dateStr > toDateOnly(new Date())) {
      setDateError(t('ValidationRefundDateInFuture'));
      return;
    }
    if (expenseDate && dateStr < expenseDate) {
      setDateError(t('ValidationRefundDateBeforeExpense'));
      return;
    }

    const parsed = {
      name: values.name.trim(),
      amount: parseFloat(String(values.amount).replace(',', '.')) || 0,
      date: dateStr,
    };

    if (isEdit) {
      patchRefund.mutate(buildPatch(parsed as Record<string, unknown>), {
        onSuccess: () => navigation.goBack(),
        onError: (error) => {
          captureError(error, { screen: 'RefundFormScreen', action: 'updateRefund' });
          handleApiError(error);
        },
      });
    } else {
      createRefund.mutate({
        ...parsed,
        ...(expenseItemId ? { expenseItemId } : {})
      }, {
        onSuccess: () => navigation.goBack(),
        onError: (error) => {
          captureError(error, { screen: 'RefundFormScreen', action: 'createRefund' });
          handleApiError(error);
        },
      });
    }
  };

  const isMutating = createRefund.isPending || patchRefund.isPending;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ErrorBanner
        visible={!!apiError}
        message={apiError}
        onDismiss={() => setApiError(undefined)}
      />
      {expenseItemName && (
        <Text testID="refund-target-hint" style={[styles.targetHint, { color: colors.onSurfaceVariant }]}>
          {t('LabelRefundForItem', { item: expenseItemName })}
        </Text>
      )}
      <Text variant="headlineSmall" style={[styles.title, { color: colors.onSurface }]}>
        {isEdit ? (t('LabelEditRefund') ?? 'Edit refund') : (t('LabelAddRefund') ?? 'Add refund')}
      </Text>
      <Text
        testID="refund-remaining-hint"
        style={[styles.hint, { color: colors.onSurfaceVariant }]}
      >
        {t('LabelRefundRemaining', { amount: `${sym} ${fmt(remainingRefundable)}` })}
      </Text>

      <Controller
        control={control}
        name="name"
        rules={{
          required: t('RequiredField') ?? 'Required',
          maxLength: {
            value: 150,
            message: t('ValidationRefundNameMaxLength'),
          },
        }}
        render={({ field: { onChange, value } }) => (
          <TextInput
            testID="refund-name"
            label={t('FieldName') ?? 'Name'}
            value={value}
            onChangeText={onChange}
            style={styles.input}
            error={!!errors.name}
          />
        )}
      />
      {errors.name && <HelperText type="error">{errors.name.message}</HelperText>}

      <Controller
        control={control}
        name="amount"
        rules={{
          required: t('RequiredField') ?? 'Required',
          validate: validateAmount,
        }}
        render={({ field: { onChange, value } }) => (
          <TextInput
            testID="refund-amount"
            label={t('FieldAmount') ?? 'Amount'}
            value={value}
            onChangeText={onChange}
            keyboardType="decimal-pad"
            style={styles.input}
            error={!!errors.amount}
          />
        )}
      />
      {errors.amount && <HelperText type="error">{errors.amount.message}</HelperText>}

      <Button
        testID="refund-date-button"
        mode="outlined"
        onPress={() => setShowDatePicker(true)}
        style={styles.input}
      >
        {t('FieldDate') ?? 'Date'}: {toDateOnly(date)}
      </Button>
      {showDatePicker && (
        <DateTimePicker
          value={date}
          mode="date"
          maximumDate={new Date()}
          minimumDate={expenseDate ? fromDateOnly(expenseDate) : undefined}
          onChange={(_e, selected) => {
            setShowDatePicker(false);
            if (selected) {
              setDate(selected);
              setDateError(undefined);
            }
          }}
        />
      )}
      {dateError && <HelperText type="error">{dateError}</HelperText>}

      <Button
        testID="refund-submit"
        mode="contained"
        onPress={handleSubmit(onSubmit) as unknown as () => void}
        loading={isMutating}
        disabled={isMutating}
        style={styles.button}
      >
        {isEdit ? (t('ButtonSave') ?? 'Save') : (t('ButtonAdd') ?? 'Add')}
      </Button>
      <Button
        testID="refund-cancel"
        mode="text"
        onPress={() => navigation.goBack()}
        style={styles.link}
      >
        {t('ButtonCancel') ?? 'Cancel'}
      </Button>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 4 },
  title: { marginBottom: 8, fontWeight: 'bold' },
  targetHint: { marginBottom: 4, fontSize: 13, fontWeight: '600' },
  hint: { marginBottom: 16, fontSize: 13 },
  input: { marginBottom: 4 },
  button: { marginTop: 16 },
  link: { marginTop: 4 },
});
