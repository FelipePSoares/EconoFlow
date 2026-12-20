import { apiClient } from './client';
import type {
  Expense,
  CreateExpenseRequest,
  CreateRefundRequest,
  PatchOperation,
  Refund,
} from './types';

const expenseUrl = (projectId: string, categoryId: string, expenseId: string) =>
  `/api/Projects/${projectId}/Categories/${categoryId}/Expenses/${expenseId}`;

const refundsUrl = (projectId: string, categoryId: string, expenseId: string) =>
  `${expenseUrl(projectId, categoryId, expenseId)}/Refunds`;

export const getExpenses = (projectId: string, categoryId: string, from: string, to: string) =>
  apiClient.get<Expense[]>(`/api/Projects/${projectId}/Categories/${categoryId}/Expenses`, {
    params: { from, to },
  });

export const getExpense = (projectId: string, categoryId: string, expenseId: string) =>
  apiClient.get<Expense>(
    `/api/Projects/${projectId}/Categories/${categoryId}/Expenses/${expenseId}`
  );

export const createExpense = (
  projectId: string,
  categoryId: string,
  data: CreateExpenseRequest
) =>
  apiClient.post<Expense>(
    `/api/Projects/${projectId}/Categories/${categoryId}/Expenses`,
    data
  );

export const patchExpense = (
  projectId: string,
  categoryId: string,
  id: string,
  ops: PatchOperation[]
) =>
  apiClient.patch<Expense>(
    `/api/Projects/${projectId}/Categories/${categoryId}/Expenses/${id}`,
    ops
  );

export const deleteExpense = (projectId: string, categoryId: string, id: string) =>
  apiClient.delete(`/api/Projects/${projectId}/Categories/${categoryId}/Expenses/${id}`);

export const deleteExpenseItem = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  expenseItemId: string
) =>
  apiClient.delete(
    `/api/Projects/${projectId}/Categories/${categoryId}/Expenses/${expenseId}/ExpenseItems/${expenseItemId}`
  );

export const restoreExpense = (projectId: string, categoryId: string, id: string) =>
  apiClient.put(`/api/Projects/${projectId}/Categories/${categoryId}/Expenses/${id}/restore`);

export const restoreExpenseItem = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  expenseItemId: string
) =>
  apiClient.put(
    `/api/Projects/${projectId}/Categories/${categoryId}/Expenses/${expenseId}/ExpenseItems/${expenseItemId}/restore`
  );

export const getRefunds = (projectId: string, categoryId: string, expenseId: string) =>
  apiClient.get<Refund[]>(refundsUrl(projectId, categoryId, expenseId));

export const createRefund = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  data: CreateRefundRequest
) => apiClient.post<Refund>(refundsUrl(projectId, categoryId, expenseId), data);

export const patchRefund = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  refundId: string,
  ops: PatchOperation[]
) =>
  apiClient.patch<Refund>(
    `${refundsUrl(projectId, categoryId, expenseId)}/${refundId}`,
    ops
  );

export const deleteRefund = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  refundId: string
) => apiClient.delete(`${refundsUrl(projectId, categoryId, expenseId)}/${refundId}`);

export const restoreRefund = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  refundId: string
) =>
  apiClient.put(
    `${refundsUrl(projectId, categoryId, expenseId)}/${refundId}/restore`
  );
