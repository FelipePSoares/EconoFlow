/**
 * Which screen a session is currently showing, for the pieces outside the session stack.
 *
 * The unlock gate is a screen of `SessionNavigator`, but `LockOverlay` is rendered by `App`
 * over the whole tree and has to know whether it is looking at a session that is still
 * opening or at one that is already running. Importing the navigator (or a screen) from the
 * overlay would be a cycle: the gate imports the overlay's siblings, and the overlay is part
 * of App's tree.
 *
 * So the navigator publishes its state here, and everything else reads it. It is a one-way
 * dependency: this module knows nothing about React or navigation.
 */
let currentRouteName: string | null = null;
let sessionRunning = false;

/** The routes a session opens on: the lock screens, before the app itself. */
const UNLOCK_ROUTES: ReadonlySet<string> = new Set(['BiometricGate', 'PinEntry', 'PinSetup']);

const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of Array.from(listeners)) listener();
};

/**
 * Records the route the root navigator is focused on.
 *
 * `App` calls this from the root `NavigationContainer` on ready and on every state change, so
 * the value follows the actual focused leaf (the gate, Main, the running tab screen) instead
 * of the session's initial entry.
 */
export const setSessionRoute = (routeName: string | null): void => {
  if (currentRouteName === routeName) return;
  currentRouteName = routeName;
  notify();
};

/** The route the session stack is showing, or `null` when no session is mounted. */
export const getSessionRoute = (): string | null => currentRouteName;

/**
 * Whether the session is still on one of its unlock screens.
 *
 * `false` at launch, before the session mounts: nothing is locked in front of the customer
 * yet, and the overlay that asks this is only rendered for an authenticated session.
 */
export const isSessionOnUnlockScreen = (): boolean =>
  currentRouteName !== null && UNLOCK_ROUTES.has(currentRouteName);

/**
 * Whether the signed-in app is now running behind the lock overlay.
 *
 * A focused route is not enough to prove that: at cold start the navigation tree can still
 * show the previous screen while `AppGate` waits for the lock stores, and the unlock gate
 * has not mounted yet. Only the signed-in tree itself can say that it is running, which is
 * why `MainNavigator` sets this on mount and clears it on unmount. The overlay must not ask
 * for a sensor while this is false — the gate owns that prompt.
 */
export const setSessionRunning = (running: boolean): void => {
  if (sessionRunning === running) return;
  sessionRunning = running;
  notify();
};

/** Whether the signed-in tree is mounted. */
export const isSessionRunning = (): boolean => sessionRunning;

/**
 * Whether the in-app lock may show its own sensor prompt.
 *
 * The overlay is for a session that is already running. While the session is still opening
 * (or an unlock screen is the focused route) the gate/PIN screens own the prompt.
 */
export const isSessionPromptAllowed = (): boolean =>
  sessionRunning && !isSessionOnUnlockScreen();

/** Subscribes to route and running-session changes. */
export const subscribeSessionState = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
