import * as ExpensesApi from '../../api/expenses.api';
import {
  useCreateRefund,
  useDeleteRefund,
  usePatchRefund,
  useRestoreRefund,
} from '../useRefunds';
import type { CreateRefundRequest, PatchOperation } from '../../api/types';

jest.mock('../../api/expenses.api');

const mockInvalidateQueries = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useMutation: jest.fn((opts) => ({
    mutate: jest.fn(),
    mutateAsync: jest.fn(),
    isPending: false,
    _opts: opts,
  })),
  useQueryClient: jest.fn(() => ({ invalidateQueries: mockInvalidateQueries })),
}));

type MutationOptions = {
  mutationFn: (args: unknown) => Promise<unknown>;
  onSuccess?: () => void;
};

function captureMutationOptions(): MutationOptions {
  const { useMutation } = jest.requireMock('@tanstack/react-query') as { useMutation: jest.Mock };
  return useMutation.mock.calls[useMutation.mock.calls.length - 1][0] as MutationOptions;
}

const expectInvalidation = () => {
  expect(mockInvalidateQueries).toHaveBeenCalledWith({
    queryKey: ['expenses', 'proj-1', 'cat-1', '2026-06'],
  });
  expect(mockInvalidateQueries).toHaveBeenCalledWith({
    queryKey: ['categories', 'proj-1', '2026-06'],
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  (ExpensesApi.createRefund as jest.Mock).mockResolvedValue({ data: { id: 'ref-1' } });
  (ExpensesApi.patchRefund as jest.Mock).mockResolvedValue({ data: { id: 'ref-1' } });
  (ExpensesApi.deleteRefund as jest.Mock).mockResolvedValue({ status: 204 });
  (ExpensesApi.restoreRefund as jest.Mock).mockResolvedValue({ status: 200 });
});

describe('useCreateRefund', () => {
  it('creates the refund with the expense id and returns the created refund', async () => {
    useCreateRefund('proj-1', 'cat-1', 'exp-1', '2026-06');
    const { mutationFn } = captureMutationOptions();
    const data: CreateRefundRequest = {
      name: 'Returned shoes',
      date: '2026-06-10',
      amount: 5,
    };

    await expect(mutationFn(data)).resolves.toEqual({ id: 'ref-1' });
    expect(ExpensesApi.createRefund).toHaveBeenCalledWith('proj-1', 'cat-1', 'exp-1', data);
  });

  it('invalidates the expense month list and the category month list on success', () => {
    useCreateRefund('proj-1', 'cat-1', 'exp-1', '2026-06');
    captureMutationOptions().onSuccess?.();
    expectInvalidation();
  });
});

describe('usePatchRefund', () => {
  it('patches the refund with JSON Patch operations', async () => {
    usePatchRefund('proj-1', 'cat-1', 'exp-1', 'ref-1', '2026-06');
    const { mutationFn } = captureMutationOptions();
    const ops: PatchOperation[] = [{ op: 'replace', path: '/amount', value: 4 }];

    await mutationFn(ops);

    expect(ExpensesApi.patchRefund).toHaveBeenCalledWith(
      'proj-1',
      'cat-1',
      'exp-1',
      'ref-1',
      ops,
    );
  });

  it('invalidates the expense month list and the category month list on success', () => {
    usePatchRefund('proj-1', 'cat-1', 'exp-1', 'ref-1', '2026-06');
    captureMutationOptions().onSuccess?.();
    expectInvalidation();
  });
});

describe('useDeleteRefund', () => {
  it('deletes the refund for the given expense and refund ids', async () => {
    useDeleteRefund('proj-1', 'cat-1', '2026-06');
    const { mutationFn } = captureMutationOptions();

    await mutationFn({ expenseId: 'exp-1', refundId: 'ref-1' });

    expect(ExpensesApi.deleteRefund).toHaveBeenCalledWith('proj-1', 'cat-1', 'exp-1', 'ref-1');
  });

  it('invalidates the expense month list and the category month list on success', () => {
    useDeleteRefund('proj-1', 'cat-1', '2026-06');
    captureMutationOptions().onSuccess?.();
    expectInvalidation();
  });
});

describe('useRestoreRefund', () => {
  it('restores the refund for the given expense and refund ids', async () => {
    useRestoreRefund('proj-1', 'cat-1', '2026-06');
    const { mutationFn } = captureMutationOptions();

    await mutationFn({ expenseId: 'exp-1', refundId: 'ref-1' });

    expect(ExpensesApi.restoreRefund).toHaveBeenCalledWith('proj-1', 'cat-1', 'exp-1', 'ref-1');
  });

  it('invalidates the expense month list and the category month list on success', () => {
    useRestoreRefund('proj-1', 'cat-1', '2026-06');
    captureMutationOptions().onSuccess?.();
    expectInvalidation();
  });
});
