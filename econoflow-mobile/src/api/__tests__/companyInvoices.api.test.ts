import {
  getCompanyInvoices,
  getCompanyInvoice,
  getCompanyInvoiceSummary,
  createCompanyInvoice,
  updateCompanyInvoice,
  deleteCompanyInvoice,
  markCompanyInvoicePaid,
  reverseCompanyInvoicePayment,
} from '../companyInvoices.api';
import { putCompanyMode } from '../projects.api';
import { apiClient } from '../client';
import type { CompanyInvoiceRequest } from '../types';

jest.mock('../client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockGet = apiClient.get as jest.Mock;
const mockPost = apiClient.post as jest.Mock;
const mockPut = apiClient.put as jest.Mock;
const mockDelete = apiClient.delete as jest.Mock;

const request: CompanyInvoiceRequest = {
  name: 'Website redesign',
  amount: 1200,
  clientName: 'ACME',
  invoiceDate: '2026-06-01',
  dueDate: '2026-06-30',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockResolvedValue({ data: {}, status: 200 });
  mockPost.mockResolvedValue({ data: {}, status: 201 });
  mockPut.mockResolvedValue({ data: {}, status: 200 });
  mockDelete.mockResolvedValue({ status: 204 });
});

describe('company invoice API routes', () => {
  it('lists every invoice of the project through the contract route', async () => {
    const invoices = [{ id: 'inv-1' }];
    mockGet.mockResolvedValue({ data: invoices, status: 200 });

    const response = await getCompanyInvoices('proj-1');

    expect(mockGet).toHaveBeenCalledWith('/api/Projects/proj-1/CompanyInvoices');
    expect(response.data).toEqual(invoices);
  });

  it('gets one invoice by id within the project', async () => {
    await getCompanyInvoice('proj-1', 'inv-1');

    expect(mockGet).toHaveBeenCalledWith('/api/Projects/proj-1/CompanyInvoices/inv-1');
  });

  it('gets the project-scoped summary', async () => {
    await getCompanyInvoiceSummary('proj-1');

    expect(mockGet).toHaveBeenCalledWith('/api/Projects/proj-1/CompanyInvoices/summary');
  });

  it('creates an invoice with the editable fields only', async () => {
    await createCompanyInvoice('proj-1', request);

    expect(mockPost).toHaveBeenCalledWith(
      '/api/Projects/proj-1/CompanyInvoices',
      request,
    );
    expect(Object.keys(request).sort()).toEqual([
      'amount',
      'clientName',
      'dueDate',
      'invoiceDate',
      'name',
    ]);
  });

  it('updates an invoice by id', async () => {
    await updateCompanyInvoice('proj-1', 'inv-1', request);

    expect(mockPut).toHaveBeenCalledWith(
      '/api/Projects/proj-1/CompanyInvoices/inv-1',
      request,
    );
  });

  it('deletes an invoice by id', async () => {
    await deleteCompanyInvoice('proj-1', 'inv-1');

    expect(mockDelete).toHaveBeenCalledWith('/api/Projects/proj-1/CompanyInvoices/inv-1');
  });

  it('marks an invoice as paid through the pay action without an amount body', async () => {
    await markCompanyInvoicePaid('proj-1', 'inv-1');

    expect(mockPost).toHaveBeenCalledWith(
      '/api/Projects/proj-1/CompanyInvoices/inv-1/pay',
    );
  });

  it('reverses a payment through the reverse action', async () => {
    await reverseCompanyInvoicePayment('proj-1', 'inv-1');

    expect(mockPost).toHaveBeenCalledWith(
      '/api/Projects/proj-1/CompanyInvoices/inv-1/reverse',
    );
  });
});

describe('project company mode API', () => {
  it('puts the dedicated company mode body without touching the generic project patch', async () => {
    const updated = { id: 'proj-1', name: 'Studio', preferredCurrency: 'EUR', isCompany: true };
    mockPut.mockResolvedValue({ data: updated, status: 200 });

    const response = await putCompanyMode('proj-1', true);

    expect(mockPut).toHaveBeenCalledWith('/api/Projects/proj-1/company', { isCompany: true });
    expect(response.data).toEqual(updated);
  });

  it('sends false when reverting to a personal project', async () => {
    await putCompanyMode('proj-1', false);

    expect(mockPut).toHaveBeenCalledWith('/api/Projects/proj-1/company', { isCompany: false });
  });
});
