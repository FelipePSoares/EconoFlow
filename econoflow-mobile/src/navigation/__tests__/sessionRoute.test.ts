import {
  isSessionOnUnlockScreen,
  isSessionPromptAllowed,
  setSessionRoute,
  setSessionRunning,
  subscribeSessionState,
} from '../sessionRoute';

describe('sessionRoute', () => {
  afterEach(() => {
    setSessionRunning(false);
    setSessionRoute(null);
  });

  it('reports the unlock screens from the focused route', () => {
    setSessionRoute('BiometricGate');
    expect(isSessionOnUnlockScreen()).toBe(true);

    setSessionRoute('MonthlyOverview');
    expect(isSessionOnUnlockScreen()).toBe(false);
  });

  it('tells subscribers when the focused route changes', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeSessionState(listener);

    setSessionRoute('BiometricGate');
    setSessionRoute('MonthlyOverview');

    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    setSessionRoute('PinEntry');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('allows the in-app lock prompt only once Main is running and no unlock screen is focused', () => {
    setSessionRunning(true);
    setSessionRoute('BiometricGate');
    expect(isSessionPromptAllowed()).toBe(false);

    setSessionRoute('MonthlyOverview');
    expect(isSessionPromptAllowed()).toBe(true);

    setSessionRunning(false);
    expect(isSessionPromptAllowed()).toBe(false);
  });
});
