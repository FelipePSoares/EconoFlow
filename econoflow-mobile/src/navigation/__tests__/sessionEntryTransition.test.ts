import { createSessionEntryTransition } from '../sessionEntryTransition';

const mockAppState = {
  currentState: 'active' as string,
  listeners: new Set<(state: string) => void>(),
};

jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: {
    get currentState() {
      return mockAppState.currentState;
    },
    addEventListener: (
      _event: string,
      listener: (state: string) => void,
    ) => {
      mockAppState.listeners.add(listener);
      return {
        remove: () => {
          mockAppState.listeners.delete(listener);
        },
      };
    },
  },
}));

const emitAppState = (state: string) => {
  mockAppState.currentState = state;
  for (const listener of Array.from(mockAppState.listeners)) listener(state);
};

type NavigationState = { index: number; routes: { name: string }[] };

const makeNavigation = (options: { focused?: boolean; applied?: boolean } = {}) => {
  let state: NavigationState = {
    index: 0,
    routes: [{ name: 'BiometricGate' }],
  };
  let focused = options.focused ?? true;
  const focusListeners = new Set<() => void>();
  let applied = options.applied ?? true;

  const navigation = {
    isFocused: jest.fn(() => focused),
    addListener: jest.fn((_event: string, listener: () => void) => {
      focusListeners.add(listener);
      return () => {
        focusListeners.delete(listener);
      };
    }),
    getState: jest.fn(() => state),
    reset: jest.fn((config: { index: number; routes: { name: string }[] }) => {
      if (!applied) return;
      state = { index: config.index, routes: config.routes };
      focused = false;
    }),
  };

  return {
    navigation,
    focus: () => {
      focused = true;
      for (const listener of Array.from(focusListeners)) listener();
    },
    setApplied: (value: boolean) => {
      applied = value;
    },
  };
};

describe('sessionEntryTransition', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAppState.currentState = 'active';
    mockAppState.listeners.clear();
  });

  it('unlocks and enters once the app is active and the screen is focused', async () => {
    const { navigation } = makeNavigation();
    const setUnlocked = jest.fn();
    const onFailure = jest.fn();
    const transition = createSessionEntryTransition({
      navigation: navigation as never,
      setUnlocked,
      onFailure,
    });

    const entered = await transition.enter('Main');

    expect(entered).toBe(true);
    expect(setUnlocked).toHaveBeenCalled();
    expect(navigation.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'Main' }],
    });
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('does not dispatch until the app is back in the foreground', async () => {
    mockAppState.currentState = 'background';
    const { navigation } = makeNavigation();
    const setUnlocked = jest.fn();
    const transition = createSessionEntryTransition({ navigation: navigation as never, setUnlocked });

    const pending = transition.enter('Main');
    await Promise.resolve();
    expect(navigation.reset).not.toHaveBeenCalled();
    expect(setUnlocked).not.toHaveBeenCalled();

    emitAppState('active');

    expect(await pending).toBe(true);
    expect(navigation.reset).toHaveBeenCalledTimes(1);
    expect(setUnlocked).toHaveBeenCalled();
  });

  it('waits for the owning screen to become focused', async () => {
    const { navigation, focus } = makeNavigation({ focused: false });
    const transition = createSessionEntryTransition({
      navigation: navigation as never,
      setUnlocked: jest.fn(),
    });

    const pending = transition.enter('Main');
    await Promise.resolve();
    expect(navigation.reset).not.toHaveBeenCalled();

    focus();

    expect(await pending).toBe(true);
    expect(navigation.reset).toHaveBeenCalledTimes(1);
  });

  it('joins concurrent requests into one transition', async () => {
    const { navigation } = makeNavigation();
    const transition = createSessionEntryTransition({
      navigation: navigation as never,
      setUnlocked: jest.fn(),
    });

    const first = transition.enter('Main');
    const second = transition.enter('Main');
    expect(second).toBe(first);

    expect(await first).toBe(true);
    expect(navigation.reset).toHaveBeenCalledTimes(1);
  });

  it('retries once when the navigator did not apply the reset, then reports failure', async () => {
    const { navigation } = makeNavigation({ applied: false });
    const onFailure = jest.fn();
    const transition = createSessionEntryTransition({
      navigation: navigation as never,
      setUnlocked: jest.fn(),
      onFailure,
    });

    expect(await transition.enter('Main')).toBe(false);
    expect(navigation.reset).toHaveBeenCalledTimes(2);
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('does not enter after it is cancelled while waiting for the foreground', async () => {
    mockAppState.currentState = 'background';
    const { navigation } = makeNavigation();
    const setUnlocked = jest.fn();
    const transition = createSessionEntryTransition({ navigation: navigation as never, setUnlocked });

    const pending = transition.enter('Main');
    await Promise.resolve();
    transition.cancel();
    expect(await pending).toBe(false);

    emitAppState('active');
    await Promise.resolve();

    expect(navigation.reset).not.toHaveBeenCalled();
    expect(setUnlocked).not.toHaveBeenCalled();
  });
});
