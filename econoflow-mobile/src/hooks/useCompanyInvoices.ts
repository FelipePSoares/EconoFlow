import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as CompanyInvoicesApi from '../api/companyInvoices.api';
import type { CompanyInvoiceRequest } from '../api/types';

const companyInvoicesKey = (projectId: string) =>
  ['companyInvoices', projectId] as const;

export const useCompanyInvoices = (projectId: string, enabled = true) =>
  useQuery({
    queryKey: [...companyInvoicesKey(projectId), 'list'],
    queryFn: () => CompanyInvoicesApi.getCompanyInvoices(projectId).then((r) => r.data),
    enabled: !!projectId && enabled,
    staleTime: 30_000,
  });

export const useCompanyInvoice = (projectId: string, invoiceId: string) =>
  useQuery({
    queryKey: [...companyInvoicesKey(projectId), 'detail', invoiceId],
    queryFn: () => CompanyInvoicesApi.getCompanyInvoice(projectId, invoiceId).then((r) => r.data),
    enabled: !!projectId && !!invoiceId,
    staleTime: 30_000,
  });

export const useCompanyInvoiceSummary = (projectId: string, enabled = true) =>
  useQuery({
    queryKey: [...companyInvoicesKey(projectId), 'summary'],
    queryFn: () => CompanyInvoicesApi.getCompanyInvoiceSummary(projectId).then((r) => r.data),
    enabled: !!projectId && enabled,
    staleTime: 30_000,
  });

const useInvalidateCompanyInvoices = (projectId: string) => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: companyInvoicesKey(projectId) });
};

/**
 * Paying or reversing moves money between the invoice ledger and earned income. Every
 * cached income month for the project is invalidated, not the month the user happens to be
 * looking at: the backend decides which month (if any) receives today's payment, so a
 * different month is refetched unchanged rather than showing the receipt in the wrong place.
 */
const useInvalidateInvoicesAndIncome = (projectId: string) => {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: companyInvoicesKey(projectId) });
    queryClient.invalidateQueries({ queryKey: ['incomes', projectId] });
  };
};

export const useCreateCompanyInvoice = (projectId: string) => {
  const invalidate = useInvalidateCompanyInvoices(projectId);
  return useMutation({
    mutationFn: (data: CompanyInvoiceRequest) =>
      CompanyInvoicesApi.createCompanyInvoice(projectId, data).then((r) => r.data),
    onSuccess: invalidate,
  });
};

export const useUpdateCompanyInvoice = (projectId: string) => {
  const invalidate = useInvalidateCompanyInvoices(projectId);
  return useMutation({
    mutationFn: ({ invoiceId, data }: { invoiceId: string; data: CompanyInvoiceRequest }) =>
      CompanyInvoicesApi.updateCompanyInvoice(projectId, invoiceId, data).then((r) => r.data),
    onSuccess: invalidate,
  });
};

export const useDeleteCompanyInvoice = (projectId: string) => {
  const invalidate = useInvalidateCompanyInvoices(projectId);
  return useMutation({
    mutationFn: (invoiceId: string) =>
      CompanyInvoicesApi.deleteCompanyInvoice(projectId, invoiceId),
    onSuccess: invalidate,
  });
};

export const useMarkCompanyInvoicePaid = (projectId: string) => {
  const invalidate = useInvalidateInvoicesAndIncome(projectId);
  return useMutation({
    mutationFn: (invoiceId: string) =>
      CompanyInvoicesApi.markCompanyInvoicePaid(projectId, invoiceId).then((r) => r.data),
    onSuccess: invalidate,
  });
};

export const useReverseCompanyInvoicePayment = (projectId: string) => {
  const invalidate = useInvalidateInvoicesAndIncome(projectId);
  return useMutation({
    mutationFn: (invoiceId: string) =>
      CompanyInvoicesApi.reverseCompanyInvoicePayment(projectId, invoiceId).then((r) => r.data),
    onSuccess: invalidate,
  });
};
