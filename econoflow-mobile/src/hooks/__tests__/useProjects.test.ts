import * as ProjectsApi from '../../api/projects.api';
import { useSetCompanyMode } from '../useProjects';

jest.mock('../../api/projects.api');

const mockInvalidateQueries = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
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

const lastMutationOptions = (): MutationOptions => {
  const { useMutation } = jest.requireMock('@tanstack/react-query') as { useMutation: jest.Mock };
  const calls = useMutation.mock.calls;
  return calls[calls.length - 1][0] as MutationOptions;
};

beforeEach(() => {
  jest.clearAllMocks();
  (ProjectsApi.putCompanyMode as jest.Mock).mockResolvedValue({
    data: { id: 'proj-1', name: 'Studio', preferredCurrency: 'EUR', isCompany: true },
  });
});

describe('useSetCompanyMode', () => {
  it('sends the project id and desired company mode through the dedicated API', async () => {
    useSetCompanyMode();
    const { mutationFn } = lastMutationOptions();

    await expect(mutationFn({ projectId: 'proj-1', isCompany: true })).resolves.toEqual({
      id: 'proj-1',
      name: 'Studio',
      preferredCurrency: 'EUR',
      isCompany: true,
    });
    expect(ProjectsApi.putCompanyMode).toHaveBeenCalledWith('proj-1', true);
  });

  it('invalidates the project list so the new mode is read back from the backend', () => {
    useSetCompanyMode();
    lastMutationOptions().onSuccess?.();

    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['projects'] });
  });
});
