import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { CreateProjectScreen } from '../CreateProjectScreen';

// ─── Navigation mock ──────────────────────────────────────────────────────────

jest.mock('@react-navigation/native', () => ({
  CommonActions: {
    reset: jest.fn((payload) => ({ type: 'RESET', payload })),
  },
}));

// ─── UI infrastructure mocks ─────────────────────────────────────────────────

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../../../theme/useAuroraSkin', () => ({
  useAuroraSkin: () => ({ dark: false, ink: '#000', ink2: '#666', hair: '#ccc' }),
}));

jest.mock('react-native-paper', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    HelperText: ({ children }: { children: React.ReactNode }) =>
      React.createElement(Text, null, children),
  };
});

jest.mock('../../../components/common/GlassScreen', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassScreen: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../components/common/GlassCard', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GlassCard: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('../../../components/common/ErrorBanner', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    ErrorBanner: ({ visible, message }: { visible: boolean; message?: string }) =>
      visible
        ? React.createElement(Text, { testID: 'error-banner' }, message ?? 'Error')
        : null,
  };
});

const mockAuthHero = jest.fn(() => null);
jest.mock('../../../components/auth/AuthHero', () => ({
  AuthHero: mockAuthHero,
}));

jest.mock('../../../components/auth/AuroraField', () => {
  const React = require('react');
  const { TextInput } = require('react-native');
  return {
    AuroraField: ({ testID, placeholder, value, onChangeText }: {
      testID?: string;
      placeholder?: string;
      value?: string;
      onChangeText?: (t: string) => void;
    }) =>
      React.createElement(TextInput, {
        testID: testID ?? placeholder,
        value,
        onChangeText,
      }),
  };
});

jest.mock('../../../components/auth/AuroraPrimaryButton', () => {
  const React = require('react');
  const { TouchableOpacity, Text } = require('react-native');
  return {
    AuroraPrimaryButton: ({
      label, onPress, loading,
    }: { label: string; onPress: () => void; loading?: boolean }) =>
      loading
        ? React.createElement(Text, { testID: 'loading-indicator' }, 'Loading')
        : React.createElement(
            TouchableOpacity,
            { onPress, testID: label },
            React.createElement(Text, null, label),
          ),
  };
});

jest.mock('../../../components/common/CurrencyPickerField', () => {
  const React = require('react');
  const { TouchableOpacity, Text } = require('react-native');
  return {
    CurrencyPickerField: ({
      value,
      testID,
    }: {
      value?: string;
      onChange?: (c: string) => void;
      testID?: string;
      dark?: boolean;
      hasError?: boolean;
    }) =>
      React.createElement(
        TouchableOpacity,
        { testID: testID ?? 'currency-picker-field' },
        React.createElement(Text, null, value ?? ''),
      ),
  };
});

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

// ─── Sentry mock ─────────────────────────────────────────────────────────────

const mockCaptureError = jest.fn();
jest.mock('../../../monitoring/sentry', () => ({
  captureError: (...args: unknown[]) => mockCaptureError(...args),
}));

// ─── Store / hook mocks ───────────────────────────────────────────────────────

const mockMutateAsync = jest.fn();
const mockSetCompanyModeMutateAsync = jest.fn();
const mockSetSelectedProject = jest.fn();

jest.mock('../../../hooks/useProjects', () => ({
  useCreateProject: jest.fn(() => ({
    mutateAsync: mockMutateAsync,
    isPending: false,
  })),
  useSetCompanyMode: jest.fn(() => ({
    mutateAsync: mockSetCompanyModeMutateAsync,
    isPending: false,
  })),
}));

jest.mock('../../../api/projects.api', () => ({
  putTaxYearSettings: jest.fn(),
}));

jest.mock('../../../store/projectStore', () => ({
  useProjectStore: jest.fn(() => ({
    setSelectedProject: mockSetSelectedProject,
  })),
}));

// ─── Navigation mock ──────────────────────────────────────────────────────────

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

const mockNavigation = {
  navigate: mockNavigate,
  goBack: mockGoBack,
  dispatch: jest.fn(),
  getParent: jest.fn(),
} as unknown as React.ComponentProps<typeof CreateProjectScreen>['navigation'];

// ─── Helpers ─────────────────────────────────────────────────────────────────

const MOCK_USER_PROJECT = {
  id: 'up-1',
  userId: 'u1',
  userName: 'Test',
  userEmail: 'test@test.com',
  accepted: true,
  role: 'Admin' as const,
  project: { id: 'proj-1', name: 'My Project', preferredCurrency: 'EUR', isArchived: false },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getPutTaxYearMock = (): jest.Mock =>
  (jest.requireMock('../../../api/projects.api') as any).putTaxYearSettings;

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('CreateProjectScreen', () => {
  beforeEach(() => {
    mockMutateAsync.mockReset();
    mockSetCompanyModeMutateAsync.mockReset();
    mockSetCompanyModeMutateAsync.mockResolvedValue({
      id: 'proj-1',
      name: 'My Project',
      preferredCurrency: 'EUR',
      isCompany: true,
    });
    mockNavigate.mockReset();
    mockGoBack.mockReset();
    mockSetSelectedProject.mockReset();
    getPutTaxYearMock().mockReset();
    mockAuthHero.mockClear();
    mockCaptureError.mockReset();
  });

  it('shows required field error when name is empty on submit', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.press(screen.getByTestId('ButtonCreate'));

    expect(await screen.findByText('RequiredField')).toBeTruthy();
  });

  it('shows conditional tax year fields when Custom Start Month is selected', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.press(screen.getByText('TaxYearTypeCustom'));

    expect(screen.getByTestId('FieldTaxYearStartMonth')).toBeTruthy();
    expect(screen.getByTestId('FieldTaxYearStartDay')).toBeTruthy();
  });

  it('hides conditional fields when Calendar Year is selected', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.press(screen.getByText('TaxYearTypeCustom'));
    await fireEvent.press(screen.getByText('TaxYearTypeCalendar'));

    expect(screen.queryByTestId('FieldTaxYearStartMonth')).toBeNull();
    expect(screen.queryByTestId('FieldTaxYearStartDay')).toBeNull();
  });

  it('renders currency picker field instead of a plain text input for currency', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);
    expect(screen.getByTestId('currency-picker-field')).toBeTruthy();
  });

  it('calls createProject, putTaxYearSettings, sets project, and navigates to SmartSetup on success', async () => {
    mockMutateAsync.mockResolvedValue(MOCK_USER_PROJECT);
    getPutTaxYearMock().mockResolvedValue({ data: undefined });

    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.changeText(screen.getByTestId('PlaceholderProjectName'), 'My Budget');
    await fireEvent.press(screen.getByTestId('ButtonCreate'));

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'My Budget', preferredCurrency: 'EUR' }),
      );
      expect(getPutTaxYearMock()).toHaveBeenCalledWith(
        'proj-1',
        expect.objectContaining({ taxYearType: 'CalendarYear' }),
      );
      expect(mockSetSelectedProject).toHaveBeenCalledWith(MOCK_USER_PROJECT);
      expect(mockNavigate).toHaveBeenCalledWith('SmartSetup', expect.objectContaining({ projectId: 'proj-1' }));
      expect(mockSetCompanyModeMutateAsync).not.toHaveBeenCalled();
    });
  });

  it('creates a company project first and then sets company mode through the dedicated endpoint', async () => {
    mockMutateAsync.mockResolvedValue(MOCK_USER_PROJECT);
    getPutTaxYearMock().mockResolvedValue({ data: undefined });

    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.changeText(screen.getByTestId('PlaceholderProjectName'), 'My Studio');
    await fireEvent.press(screen.getByText('LabelCompanyProject'));
    await fireEvent.press(screen.getByTestId('ButtonCreate'));

    await waitFor(() => {
      expect(mockSetCompanyModeMutateAsync).toHaveBeenCalledWith({
        projectId: 'proj-1',
        isCompany: true,
      });
      expect(mockMutateAsync.mock.invocationCallOrder[0]).toBeLessThan(
        mockSetCompanyModeMutateAsync.mock.invocationCallOrder[0],
      );
      expect(mockSetSelectedProject).toHaveBeenCalledWith({
        ...MOCK_USER_PROJECT,
        project: { ...MOCK_USER_PROJECT.project, isCompany: true },
      });
      expect(mockNavigate).toHaveBeenCalledWith(
        'SmartSetup',
        expect.objectContaining({ projectId: 'proj-1' }),
      );
    });
  });

  it('shows the backend refusal in an ErrorBanner when company mode cannot be set', async () => {
    mockMutateAsync.mockResolvedValue(MOCK_USER_PROJECT);
    getPutTaxYearMock().mockResolvedValue({ data: undefined });
    mockSetCompanyModeMutateAsync.mockRejectedValue({
      response: {
        data: { errors: { IsCompany: ['Company mode is not available for this project.'] } },
      },
    });

    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.changeText(screen.getByTestId('PlaceholderProjectName'), 'My Studio');
    await fireEvent.press(screen.getByText('LabelCompanyProject'));
    await fireEvent.press(screen.getByTestId('ButtonCreate'));

    await waitFor(() => {
      expect(screen.getByTestId('error-banner')).toHaveTextContent(
        'Company mode is not available for this project.',
      );
    });
    expect(mockNavigate).not.toHaveBeenCalledWith('SmartSetup', expect.anything());
  });

  it('shows ErrorBanner when createProject API call fails', async () => {
    mockMutateAsync.mockRejectedValue(new Error('Network error'));

    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.changeText(screen.getByTestId('PlaceholderProjectName'), 'My Budget');
    await fireEvent.press(screen.getByTestId('ButtonCreate'));

    expect(await screen.findByTestId('error-banner', {}, { timeout: 3000 })).toBeTruthy();
  });

  it('calls captureError when createProject API call fails', async () => {
    const err = new Error('Network error');
    mockMutateAsync.mockRejectedValue(err);

    await render(<CreateProjectScreen navigation={mockNavigation} />);

    await fireEvent.changeText(screen.getByTestId('PlaceholderProjectName'), 'My Budget');
    await fireEvent.press(screen.getByTestId('ButtonCreate'));

    await waitFor(() => {
      expect(mockCaptureError).toHaveBeenCalledWith(
        err,
        { screen: 'CreateProjectScreen', action: 'createProject' },
      );
    });
  });

  it('calls goBack when cancel is pressed (non-onboarding context)', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);
    await fireEvent.press(screen.getByText('ButtonCancel'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('shows a skip button when fromOnboarding param is true', async () => {
    const mockRouteOnboarding = {
      key: 'CreateProject-1',
      name: 'CreateProject',
      params: { fromOnboarding: true },
    };

    await render(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      <CreateProjectScreen navigation={mockNavigation} route={mockRouteOnboarding as any} />,
    );

    expect(screen.queryByText('OnboardingSkip')).toBeTruthy();
  });

  it('does not render the AuthHero component', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);
    expect(mockAuthHero).not.toHaveBeenCalled();
  });

  it('renders a project name section label', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);
    expect(screen.getByText('LabelProjectName')).toBeTruthy();
  });

  it('renders a currency section label', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);
    expect(screen.getByText('FieldCurrency')).toBeTruthy();
  });

  it('renders a nav bar back button that calls goBack', async () => {
    await render(<CreateProjectScreen navigation={mockNavigation} />);
    await fireEvent.press(screen.getByTestId('nav-back-btn'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('skip button dispatches CommonActions.reset to the root navigator in onboarding context', async () => {
    const mockRootDispatch = jest.fn();
    const mockRootNav = { dispatch: mockRootDispatch };
    const mockTabNav = { getParent: jest.fn(() => mockRootNav) };
    const mockNavigationOnboarding = {
      ...mockNavigation,
      getParent: jest.fn(() => mockTabNav),
    } as unknown as React.ComponentProps<typeof CreateProjectScreen>['navigation'];

    const mockRouteOnboarding = {
      key: 'CreateProject-1',
      name: 'CreateProject',
      params: { fromOnboarding: true },
    };

    await render(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      <CreateProjectScreen navigation={mockNavigationOnboarding} route={mockRouteOnboarding as any} />,
    );

    await fireEvent.press(screen.getByText('OnboardingSkip'));

    expect(mockRootDispatch).toHaveBeenCalled();
  });
});
