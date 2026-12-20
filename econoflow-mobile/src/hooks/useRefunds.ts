import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as ExpensesApi from '../api/expenses.api';
import type { CreateRefundRequest, PatchOperation } from '../api/types';

const invalidateExpenseAndCategories = (
  queryClient: QueryClient,
  projectId: string,
  categoryId: string,
  month: string
) => {
  queryClient.invalidateQueries({ queryKey: ['expenses', projectId, categoryId, month] });
  queryClient.invalidateQueries({ queryKey: ['categories', projectId, month] });
};

export const useCreateRefund = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  month: string
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateRefundRequest) =>
      ExpensesApi.createRefund(projectId, categoryId, expenseId, data).then((r) => r.data),
    onSuccess: () => invalidateExpenseAndCategories(queryClient, projectId, categoryId, month),
  });
};

export const usePatchRefund = (
  projectId: string,
  categoryId: string,
  expenseId: string,
  refundId: string,
  month: string
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ops: PatchOperation[]) =>
      ExpensesApi.patchRefund(projectId, categoryId, expenseId, refundId, ops).then(
        (r) => r.data
      ),
    onSuccess: () => invalidateExpenseAndCategories(queryClient, projectId, categoryId, month),
  });
};

export const useDeleteRefund = (
  projectId: string,
  categoryId: string,
  month: string
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ expenseId, refundId }: { expenseId: string; refundId: string }) =>
      ExpensesApi.deleteRefund(projectId, categoryId, expenseId, refundId),
    onSuccess: () => invalidateExpenseAndCategories(queryClient, projectId, categoryId, month),
  });
};

export const useRestoreRefund = (
  projectId: string,
  categoryId: string,
  month: string
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ expenseId, refundId }: { expenseId: string; refundId: string }) =>
      ExpensesApi.restoreRefund(projectId, categoryId, expenseId, refundId),
    onSuccess: () => invalidateExpenseAndCategories(queryClient, projectId, categoryId, month),
  });
};
