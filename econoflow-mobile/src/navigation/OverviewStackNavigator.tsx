import React from 'react';
import { useColorScheme } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { MonthlyOverviewScreen } from '../screens/monthly/MonthlyOverviewScreen';
import { CategoryListScreen } from '../screens/expenses/CategoryListScreen';
import { ExpenseListScreen } from '../screens/expenses/ExpenseListScreen';
import { ExpenseFormScreen } from '../screens/expenses/ExpenseFormScreen';
import { RefundFormScreen } from '../screens/expenses/RefundFormScreen';
import { AddCategoryScreen } from '../screens/expenses/AddCategoryScreen';
import { IncomeListScreen } from '../screens/incomes/IncomeListScreen';
import { IncomeFormScreen } from '../screens/incomes/IncomeFormScreen';
import { RecordAttachmentsScreen } from '../screens/attachments/RecordAttachmentsScreen';
import { NotificationListScreen } from '../screens/notifications/NotificationListScreen';
import { CompanyInvoicesScreen } from '../screens/company/CompanyInvoicesScreen';
import { CompanyInvoiceDetailScreen } from '../screens/company/CompanyInvoiceDetailScreen';
import { CompanyInvoiceFormScreen } from '../screens/company/CompanyInvoiceFormScreen';
import type { CompanyInvoiceRequest } from '../api/types';

export type OverviewStackParamList = {
  MonthlyOverview: undefined;
  NotificationCentre: undefined;
  CategoryList: { month: string };
  ExpenseList: {
    categoryId: string;
    categoryName: string;
    month: string;
    /** Index of this category in the list — used to pick the Aurora accent colour. */
    categoryIndex?: number;
  };
  AddCategory: { month: string };
  ExpenseForm: {
    categoryId: string;
    month: string;
    expenseId?: string;
    initialValues?: {
      name: string;
      amount: number;
      budget: number;
      date: string;
      isDeductible: boolean;
    };
  };
  RefundForm: {
    categoryId: string;
    month: string;
    expenseId: string;
    /** Refund target id when the refund belongs to an expense item. */
    expenseItemId?: string;
    expenseItemName?: string;
    /** Gross amount of the target; the client-side cap is gross minus refunded. */
    expenseAmount: number;
    /** Total already refunded on the target, including the refund being edited. */
    refundedAmount: number;
    /** Target date (YYYY-MM-DD); a refund cannot predate it. */
    expenseDate?: string;
    refundId?: string;
    initialValues?: {
      name: string;
      amount: number;
      date: string;
    };
  };
  IncomeList: { month: string };
  IncomeForm: {
    incomeId?: string;
    month?: string;
    initialValues?: {
      name: string;
      amount: number;
      date: string;
    };
  };
  RecordAttachments: {
    kind: 'income' | 'expense';
    id: string;
    categoryId?: string;
    month: string;
    title: string;
  };
  CompanyInvoices: undefined;
  CompanyInvoiceDetail: { invoiceId: string };
  CompanyInvoiceForm: {
    invoiceId?: string;
    initialValues?: CompanyInvoiceRequest;
  };
};

const Stack = createNativeStackNavigator<OverviewStackParamList>();

// Aurora screens that own their own full-screen header — suppress the nav bar
const HEADERLESS = [
  'MonthlyOverview',
  'CategoryList',
  'ExpenseList',
  'IncomeList',
  'NotificationCentre',
  'AddCategory',
  'CompanyInvoices',
  'CompanyInvoiceDetail',
  'CompanyInvoiceForm',
] as const;

export const OverviewStackNavigator: React.FC = () => {
  const { t } = useTranslation();
  const dark = useColorScheme() === 'dark';

  const secondaryHeaderStyle = { backgroundColor: dark ? '#0c1a2b' : '#e6eff6' };
  const secondaryTintColor   = dark ? '#e6edf3' : '#0d2137';

  return (
    <Stack.Navigator
      screenOptions={({ route }) => ({
        headerShown: !(HEADERLESS as readonly string[]).includes(route.name),
        headerStyle: secondaryHeaderStyle,
        headerTintColor: secondaryTintColor,
        headerShadowVisible: false,
      })}
    >
      <Stack.Screen name="MonthlyOverview" component={MonthlyOverviewScreen} />
      <Stack.Screen
        name="CategoryList"
        component={CategoryListScreen}
        options={{ title: t('Expenses') }}
      />
      <Stack.Screen
        name="ExpenseList"
        component={ExpenseListScreen}
        options={({ route }) => ({ title: route.params.categoryName })}
      />
      <Stack.Screen
        name="AddCategory"
        component={AddCategoryScreen}
        options={{ title: t('CreateCategory') }}
      />
      <Stack.Screen
        name="ExpenseForm"
        component={ExpenseFormScreen}
        options={{ title: t('Expense') }}
      />
      <Stack.Screen
        name="RefundForm"
        component={RefundFormScreen}
        options={{ title: t('LabelRefunds') }}
      />
      <Stack.Screen
        name="IncomeList"
        component={IncomeListScreen}
        options={{ title: t('Incomes') }}
      />
      <Stack.Screen
        name="IncomeForm"
        component={IncomeFormScreen}
        options={{ title: t('Income') }}
      />
      <Stack.Screen
        name="RecordAttachments"
        component={RecordAttachmentsScreen}
        options={{ title: t('Attachments') }}
      />
      <Stack.Screen
        name="CompanyInvoices"
        component={CompanyInvoicesScreen}
        options={{ title: t('CompanyInvoices') }}
      />
      <Stack.Screen
        name="CompanyInvoiceDetail"
        component={CompanyInvoiceDetailScreen}
        options={{ title: t('CompanyInvoice') }}
      />
      <Stack.Screen
        name="CompanyInvoiceForm"
        component={CompanyInvoiceFormScreen}
        options={{ title: t('CompanyInvoice') }}
      />
      <Stack.Screen name="NotificationCentre" component={NotificationListScreen} />
    </Stack.Navigator>
  );
};
