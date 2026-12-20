import {
  getRefunds,
  createRefund,
  patchRefund,
  deleteRefund,
  restoreRefund,
} from '../expenses.api';
import { apiClient } from '../client';
import type { CreateRefundRequest, PatchOperation, Refund } from '../types';

jest.mock('../client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
    put: jest.fn(),
  },
}));

const mockGet = apiClient.get as jest.Mock;
const mockPost = apiClient.post as jest.Mock;
const mockPatch = apiClient.patch as jest.Mock;
const mockDelete = apiClient.delete as jest.Mock;
const mockPut = apiClient.put as jest.Mock;

const REFUNDS_URL =
  '/api/Projects/proj-1/Categories/cat-1/Expenses/exp-1/Refunds';

const refund: Refund = {
  id: 'ref-1',
  name: 'Returned shoes',
  date: '2024-01-10',
  amount: 5,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockResolvedValue({ data: [], status: 200 });
  mockPost.mockResolvedValue({ data: refund, status: 201 });
  mockPatch.mockResolvedValue({ data: refund, status: 200 });
  mockDelete.mockResolvedValue({ status: 204 });
  mockPut.mockResolvedValue({ status: 200 });
});

describe('getRefunds', () => {
  it('gets the refunds of an expense within the project and category', async () => {
    mockGet.mockResolvedValue({ data: [refund], status: 200 });

    const response = await getRefunds('proj-1', 'cat-1', 'exp-1');

    expect(mockGet).toHaveBeenCalledWith(REFUNDS_URL);
    expect(response.data).toEqual([refund]);
  });
});

describe('createRefund', () => {
  it('posts the name, date and amount to the expense refunds route', async () => {
    const data: CreateRefundRequest = {
      name: 'Returned shoes',
      date: '2024-01-10',
      amount: 5,
    };

    const response = await createRefund('proj-1', 'cat-1', 'exp-1', data);

    expect(mockPost).toHaveBeenCalledWith(REFUNDS_URL, data);
    expect(response.data).toEqual(refund);
  });
});

describe('patchRefund', () => {
  it('sends JSON Patch operations to the refund route', async () => {
    const ops: PatchOperation[] = [
      { op: 'replace', path: '/amount', value: 4 },
      { op: 'replace', path: '/name', value: 'Returned boots' },
    ];

    const response = await patchRefund('proj-1', 'cat-1', 'exp-1', 'ref-1', ops);

    expect(mockPatch).toHaveBeenCalledWith(`${REFUNDS_URL}/ref-1`, ops);
    expect(response.data).toEqual(refund);
  });
});

describe('deleteRefund', () => {
  it('soft-deletes the refund through its nested route', async () => {
    const response = await deleteRefund('proj-1', 'cat-1', 'exp-1', 'ref-1');

    expect(mockDelete).toHaveBeenCalledWith(`${REFUNDS_URL}/ref-1`);
    expect(response.status).toBe(204);
  });
});

describe('restoreRefund', () => {
  it('restores the refund through its nested restore route', async () => {
    const response = await restoreRefund('proj-1', 'cat-1', 'exp-1', 'ref-1');

    expect(mockPut).toHaveBeenCalledWith(`${REFUNDS_URL}/ref-1/restore`);
    expect(response.status).toBe(200);
  });
});
