import { apiClient } from './client';
import type {
  CompanyInvoice,
  CompanyInvoiceRequest,
  CompanyInvoiceSummary,
} from './types';

export const getCompanyInvoices = (projectId: string) =>
  apiClient.get<CompanyInvoice[]>(`/api/Projects/${projectId}/CompanyInvoices`);

export const getCompanyInvoice = (projectId: string, invoiceId: string) =>
  apiClient.get<CompanyInvoice>(
    `/api/Projects/${projectId}/CompanyInvoices/${invoiceId}`,
  );

export const getCompanyInvoiceSummary = (projectId: string) =>
  apiClient.get<CompanyInvoiceSummary>(
    `/api/Projects/${projectId}/CompanyInvoices/summary`,
  );

export const createCompanyInvoice = (projectId: string, data: CompanyInvoiceRequest) =>
  apiClient.post<CompanyInvoice>(`/api/Projects/${projectId}/CompanyInvoices`, data);

export const updateCompanyInvoice = (
  projectId: string,
  invoiceId: string,
  data: CompanyInvoiceRequest,
) =>
  apiClient.put<CompanyInvoice>(
    `/api/Projects/${projectId}/CompanyInvoices/${invoiceId}`,
    data,
  );

export const deleteCompanyInvoice = (projectId: string, invoiceId: string) =>
  apiClient.delete(`/api/Projects/${projectId}/CompanyInvoices/${invoiceId}`);

export const markCompanyInvoicePaid = (projectId: string, invoiceId: string) =>
  apiClient.post<CompanyInvoice>(
    `/api/Projects/${projectId}/CompanyInvoices/${invoiceId}/pay`,
  );

export const reverseCompanyInvoicePayment = (projectId: string, invoiceId: string) =>
  apiClient.post<CompanyInvoice>(
    `/api/Projects/${projectId}/CompanyInvoices/${invoiceId}/reverse`,
  );
