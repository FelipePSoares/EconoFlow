import * as CompanyInvoicesApi from '../../api/companyInvoices.api';
import {
  useCompanyInvoices,
  useCompanyInvoice,
  useCompanyInvoiceSummary,
  useCreateCompanyInvoice,
  useUpdateCompanyInvoice,
  useDeleteCompanyInvoice,
  useMarkCompanyInvoicePaid,
  useReverseCompanyInvoicePayment,
} from '../useCompanyInvoices';
import type { CompanyInvoiceRequest } from '../../api/types';

jest.mock('../../api/companyInvoices.api');

const mockInvalidateQueries = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn((opts) => ({ data: undefined, isLoading: false, _opts: opts })),
  useMutation: jest.fn((opts) => ({
    mutate: jest.fn(),
    mutateAsync: jest.fn(),
    isPending: false,
    _opts: opts,
  })),
  useQueryClient: jest.fn(() => ({ invalidateQueries: mockInvalidateQueries })),
}));

type QueryOptions = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
  enabled?: boolean;
};

type MutationOptions = {
  mutationFn: (args: unknown) => Promise<unknown>;
  onSuccess?: () => void;
};

const getUseQuery = () =>
  (jest.requireMock('@tanstack/react-query') as { useQuery: jest.Mock }).useQuery;
const getUseMutation = () =>
  (jest.requireMock('@tanstack/react-query') as { useMutation: jest.Mock }).useMutation;

const lastQueryOptions = (): QueryOptions => {
  const calls = getUseQuery().mock.calls;
  return calls[calls.length - 1][0] as QueryOptions;
};

const lastMutationOptions = (): MutationOptions => {
  const calls = getUseMutation().mock.calls;
  return calls[calls.length - 1][0] as MutationOptions;
};

const request: CompanyInvoiceRequest = {
  name: 'Website redesign',
  amount: 1200,
  clientName: 'ACME',
  invoiceDate: '2026-06-01',
  dueDate: '2026-06-30',
};

beforeEach(() => {
  jest.clearAllMocks();
  (CompanyInvoicesApi.getCompanyInvoices as jest.Mock).mockResolvedValue({ data: [{ id: 'inv-1' }] });
  (CompanyInvoicesApi.getCompanyInvoice as jest.Mock).mockResolvedValue({ data: { id: 'inv-1' } });
  (CompanyInvoicesApi.getCompanyInvoiceSummary as jest.Mock).mockResolvedValue({ data: { unpaidCount: 0 } });
  (CompanyInvoicesApi.createCompanyInvoice as jest.Mock).mockResolvedValue({ data: { id: 'inv-1' } });
  (CompanyInvoicesApi.updateCompanyInvoice as jest.Mock).mockResolvedValue({ data: { id: 'inv-1' } });
  (CompanyInvoicesApi.deleteCompanyInvoice as jest.Mock).mockResolvedValue({ status: 204 });
  (CompanyInvoicesApi.markCompanyInvoicePaid as jest.Mock).mockResolvedValue({ data: { id: 'inv-1', isPaid: true } });
  (CompanyInvoicesApi.reverseCompanyInvoicePayment as jest.Mock).mockResolvedValue({ data: { id: 'inv-1', isPaid: false } });
});

describe('company invoice queries', () => {
  it('lists all invoices under the project-scoped query key', async () => {
    useCompanyInvoices('proj-1');

    const opts = lastQueryOptions();
    expect(opts.queryKey).toEqual(['companyInvoices', 'proj-1', 'list']);
    expect(opts.enabled).toBe(true);
    await expect(opts.queryFn()).resolves.toEqual([{ id: 'inv-1' }]);
    expect(CompanyInvoicesApi.getCompanyInvoices).toHaveBeenCalledWith('proj-1');
  });

  it('is disabled without a project id', () => {
    useCompanyInvoices('');

    expect(lastQueryOptions().enabled).toBe(false);
  });

  it('can be disabled when the project is not a company', () => {
    useCompanyInvoices('proj-1', false);

    expect(lastQueryOptions().enabled).toBe(false);
  });

  it('loads one invoice under a detail query key', async () => {
    useCompanyInvoice('proj-1', 'inv-1');

    const opts = lastQueryOptions();
    expect(opts.queryKey).toEqual(['companyInvoices', 'proj-1', 'detail', 'inv-1']);
    expect(opts.enabled).toBe(true);
    await expect(opts.queryFn()).resolves.toEqual({ id: 'inv-1' });
    expect(CompanyInvoicesApi.getCompanyInvoice).toHaveBeenCalledWith('proj-1', 'inv-1');
  });

  it('does not load an invoice detail without both ids', () => {
    useCompanyInvoice('proj-1', '');

    expect(lastQueryOptions().enabled).toBe(false);
  });

  it('loads the summary under the summary query key', async () => {
    useCompanyInvoiceSummary('proj-1');

    const opts = lastQueryOptions();
    expect(opts.queryKey).toEqual(['companyInvoices', 'proj-1', 'summary']);
    expect(opts.enabled).toBe(true);
    await expect(opts.queryFn()).resolves.toEqual({ unpaidCount: 0 });
    expect(CompanyInvoicesApi.getCompanyInvoiceSummary).toHaveBeenCalledWith('proj-1');
  });

  it('can disable the summary query for a non-company project', () => {
    useCompanyInvoiceSummary('proj-1', false);

    expect(lastQueryOptions().enabled).toBe(false);
  });
});

describe('company invoice mutations', () => {
  it('creates an invoice and invalidates the invoice queries of the project', async () => {
    useCreateCompanyInvoice('proj-1');
    const { mutationFn, onSuccess } = lastMutationOptions();

    await expect(mutationFn(request)).resolves.toEqual({ id: 'inv-1' });
    expect(CompanyInvoicesApi.createCompanyInvoice).toHaveBeenCalledWith('proj-1', request);

    onSuccess?.();
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['companyInvoices', 'proj-1'] });
  });

  it('updates the given invoice and invalidates invoice queries', async () => {
    useUpdateCompanyInvoice('proj-1');
    const { mutationFn, onSuccess } = lastMutationOptions();

    await mutationFn({ invoiceId: 'inv-1', data: request });
    expect(CompanyInvoicesApi.updateCompanyInvoice).toHaveBeenCalledWith('proj-1', 'inv-1', request);

    onSuccess?.();
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['companyInvoices', 'proj-1'] });
  });

  it('deletes the given invoice and invalidates invoice queries', async () => {
    useDeleteCompanyInvoice('proj-1');
    const { mutationFn, onSuccess } = lastMutationOptions();

    await mutationFn('inv-1');
    expect(CompanyInvoicesApi.deleteCompanyInvoice).toHaveBeenCalledWith('proj-1', 'inv-1');

    onSuccess?.();
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['companyInvoices', 'proj-1'] });
  });

  it('marks an invoice paid and invalidates invoices plus every income month for the project', async () => {
    useMarkCompanyInvoicePaid('proj-1');
    const { mutationFn, onSuccess } = lastMutationOptions();

    await expect(mutationFn('inv-1')).resolves.toEqual({ id: 'inv-1', isPaid: true });
    expect(CompanyInvoicesApi.markCompanyInvoicePaid).toHaveBeenCalledWith('proj-1', 'inv-1');

    onSuccess?.();
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['companyInvoices', 'proj-1'] });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['incomes', 'proj-1'] });
  });

  it('reverses a payment and invalidates invoices plus every income month for the project', async () => {
    useReverseCompanyInvoicePayment('proj-1');
    const { mutationFn, onSuccess } = lastMutationOptions();

    await expect(mutationFn('inv-1')).resolves.toEqual({ id: 'inv-1', isPaid: false });
    expect(CompanyInvoicesApi.reverseCompanyInvoicePayment).toHaveBeenCalledWith('proj-1', 'inv-1');

    onSuccess?.();
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['companyInvoices', 'proj-1'] });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['incomes', 'proj-1'] });
  });

  it('does not invalidate earned income when only invoice metadata is created or deleted', async () => {
    useCreateCompanyInvoice('proj-1');
    lastMutationOptions().onSuccess?.();
    useDeleteCompanyInvoice('proj-1');
    lastMutationOptions().onSuccess?.();

    expect(mockInvalidateQueries).not.toHaveBeenCalledWith({ queryKey: ['incomes', 'proj-1'] });
  });
});
