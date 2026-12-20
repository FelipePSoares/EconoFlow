import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ProjectSettingsScreen } from '../ProjectSettingsScreen';

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: { primary: '#0f76a8', error: '#e74c3c', surface: '#fff', onPrimary: '#fff' },
    customColors: { income: '#2ecc71', expense: '#e74c3c', success: '#2ecc71' },
  }),
}));

jest.mock('../../../components/common/GlassScreen', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassScreen: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../components/common/GlassCard', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassCard: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../components/common/LoadingIndicator', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { LoadingIndicator: () => React.createElement(Text, { testID: 'loading-indicator' }, 'loading') };
});

jest.mock('../../../components/common/ErrorBanner', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    ErrorBanner: ({ visible, message }: { visible: boolean; message?: string }) =>
      visible ? React.createElement(Text, { testID: 'error-banner' }, message ?? '') : null,
  };
});

const mockCaptureError = jest.fn();
jest.mock('../../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

jest.mock('../../../hooks/useProjects', () => ({
  useProjects: jest.fn(),
  useSetCompanyMode: jest.fn(),
}));

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hooks = () => jest.requireMock('../../../hooks/useProjects') as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getProjectStore = (): jest.Mock =>
  (jest.requireMock('../../../store/projectStore') as any).useProjectStore;

const mockMutateAsync = jest.fn();
const mockSetSelectedProject = jest.fn();

const MOCK_PROJECT = {
  id: 'up-1',
  userId: 'u1',
  userName: 'Test',
  userEmail: 'test@test.com',
  accepted: true,
  role: 'Manager' as const,
  project: {
    id: 'proj-1',
    name: 'Studio',
    preferredCurrency: 'EUR',
    isArchived: false,
    isCompany: true,
  },
};

const mockNavigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
} as unknown as React.ComponentProps<typeof ProjectSettingsScreen>['navigation'];
const route = {
  key: 'ProjectSettings',
  name: 'ProjectSettings' as const,
  params: { projectId: 'proj-1' },
} as unknown as React.ComponentProps<typeof ProjectSettingsScreen>['route'];

const setup = ({
  role = 'Manager',
  isCompany = true,
  selectedProject = MOCK_PROJECT,
  projects = [{ ...MOCK_PROJECT, role, project: { ...MOCK_PROJECT.project, isCompany } }],
}: {
  role?: 'Admin' | 'Manager' | 'Viewer';
  isCompany?: boolean;
  selectedProject?: typeof MOCK_PROJECT | null;
  projects?: unknown[];
} = {}) => {
  hooks().useProjects.mockReturnValue({ data: projects, isLoading: false });
  getProjectStore().mockReturnValue({
    selectedProject,
    setSelectedProject: mockSetSelectedProject,
    currency: 'EUR',
  });
};

describe('ProjectSettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hooks().useProjects.mockReset();
    hooks().useSetCompanyMode.mockReset();
    getProjectStore().mockReset();
    mockMutateAsync.mockReset().mockResolvedValue({
      id: 'proj-1',
      name: 'Studio',
      preferredCurrency: 'EUR',
      isCompany: false,
    });
    hooks().useSetCompanyMode.mockReturnValue({ mutateAsync: mockMutateAsync, isPending: false });
    setup();
  });

  it('shows the current company mode and description', async () => {
    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    expect(screen.getByText('ProjectSettings')).toBeTruthy();
    expect(screen.getByText('CompanySettingsDescription')).toBeTruthy();
    expect(screen.getByTestId('company-mode-switch').props.value).toBe(true);
  });

  it('shows false for a personal project', async () => {
    setup({ isCompany: false });

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    expect(screen.getByTestId('company-mode-switch').props.value).toBe(false);
  });

  it('turns company mode off through the dedicated endpoint payload and updates the selected project', async () => {
    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    await fireEvent(screen.getByTestId('company-mode-switch'), 'valueChange', false);


    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith({ projectId: 'proj-1', isCompany: false });
      expect(mockSetSelectedProject).toHaveBeenCalledWith({
        ...MOCK_PROJECT,
        project: { ...MOCK_PROJECT.project, isCompany: false },
      });
    });
    expect(screen.getByTestId('company-mode-switch').props.value).toBe(false);
  });

  it('turns company mode on for a personal project', async () => {
    setup({ isCompany: false });
    mockMutateAsync.mockResolvedValue({
      id: 'proj-1',
      name: 'Studio',
      preferredCurrency: 'EUR',
      isCompany: true,
    });

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    await fireEvent(screen.getByTestId('company-mode-switch'), 'valueChange', true);


    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith({ projectId: 'proj-1', isCompany: true });
    });
  });

  it('surfaces the backend refusal in an ErrorBanner and reverts the switch when unpaid invoices remain', async () => {
    mockMutateAsync.mockRejectedValue({
      response: {
        status: 400,
        data: {
          errors: {
            Incomes: ['A personal project cannot contain unpaid invoices.'],
          },
        },
      },
    });

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    await fireEvent(screen.getByTestId('company-mode-switch'), 'valueChange', false);


    await waitFor(() => {
      expect(screen.getByTestId('error-banner')).toHaveTextContent(
        'A personal project cannot contain unpaid invoices.',
      );
    });
    expect(screen.getByTestId('company-mode-switch').props.value).toBe(true);
    expect(mockSetSelectedProject).not.toHaveBeenCalled();
  });

  it('does not update the selected project when another project is being changed', async () => {
    setup({
      selectedProject: {
        ...MOCK_PROJECT,
        project: { ...MOCK_PROJECT.project, id: 'proj-other', isCompany: false },
      },
    });

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    await fireEvent(screen.getByTestId('company-mode-switch'), 'valueChange', false);


    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    expect(mockSetSelectedProject).not.toHaveBeenCalled();
  });

  it('lets a Manager use the switch', async () => {
    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    expect(screen.getByTestId('company-mode-switch').props.disabled).toBe(false);
    expect(screen.queryByText('CompanySettingsViewerReadOnly')).toBeNull();
  });

  it('disables the switch and explains read-only mode to a Viewer', async () => {
    setup({ role: 'Viewer' });

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    expect(screen.getByTestId('company-mode-switch').props.disabled).toBe(true);
    expect(screen.getByText('CompanySettingsViewerReadOnly')).toBeTruthy();

    await fireEvent(screen.getByTestId('company-mode-switch'), 'valueChange', false);

    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('shows the loading indicator while projects are loading', async () => {
    hooks().useProjects.mockReturnValue({ data: undefined, isLoading: true });

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    expect(screen.getByTestId('loading-indicator')).toBeTruthy();
  });

  it('shows a not-found message when the project is missing', async () => {
    hooks().useProjects.mockReturnValue({ data: [], isLoading: false });

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    expect(screen.getByText('ErrorProjectNotFound')).toBeTruthy();
  });

  it('goes back from the header', async () => {
    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    await fireEvent.press(screen.getByTestId('project-settings-back'));

    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('ignores a second toggle while the first request is in flight', async () => {
    mockMutateAsync.mockReturnValue(new Promise(() => undefined));

    await render(<ProjectSettingsScreen navigation={mockNavigation} route={route} />);

    const toggle = screen.getByTestId('company-mode-switch');
    await act(async () => {
      void toggle.props.onChange({ nativeEvent: { value: false } });
      void toggle.props.onChange({ nativeEvent: { value: true } });
    });


    expect(mockMutateAsync).toHaveBeenCalledTimes(1);
  });
});
