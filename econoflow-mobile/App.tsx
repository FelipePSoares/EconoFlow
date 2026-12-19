import './src/i18n';
import { initSentry, navigationIntegration } from './src/monitoring/sentry';
import * as Sentry from '@sentry/react-native';
import React, { useCallback, useEffect } from 'react';
import { Linking, LogBox, View, useColorScheme } from 'react-native';
import {
  NavigationContainer,
  DarkTheme as NavDarkTheme,
  DefaultTheme as NavDefaultTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './src/api/queryClient';
import { Provider as PaperProvider, MD3LightTheme, MD3DarkTheme } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { AppGate } from './src/navigation/AppGate';
import { useAppLock } from './src/hooks/useAppLock';
import { useLockStore } from './src/store/lockStore';
import { useAuthStore } from './src/store/authStore';
import { LockOverlay } from './src/components/common/LockOverlay';
import { isE2eStartUrl } from './src/e2e/e2eStart';
import { setSessionRoute } from './src/navigation/sessionRoute';

// Initialise Sentry before any React rendering.
// Disabled in dev builds; enabled in production releases.
initSentry();

// ── The LogBox notification belongs to developers, not to the product ─────────
//
// A dev build opens a console warning in the LogBox: a black banner pinned over the bottom of
// the screen. It arrives on every launch — `usePushNotifications` warns "Registration skipped
// — not a physical device" — so it is not a warning somebody dismissed once, it is part of
// what a debug build looks like. It is a **native overlay**, which means it covers the tab bar
// for anything that measures what is on screen: Detox's `toBeVisible` needs 75% of a view
// visible, and the integration suite's "the app opened on Overview" assertion failed on a
// phone that was showing exactly that screen (the failure screenshot proves it, banner and
// all).
//
// Ignoring the notification does not throw the warnings away: they still go to the console and
// to `adb logcat`, which is what a diagnosis reads. Errors keep their red box — only the
// dismissible notification is suppressed, and only in a dev build (a release build has no
// LogBox at all).
if (__DEV__) {
  LogBox.ignoreAllLogs(true);
}

// Stable ref shared between NavigationContainer and Sentry's navigation
// integration so that every screen transition is captured as a breadcrumb.
const navigationRef = createNavigationContainerRef();

// Keep the splash screen visible while the JS bundle and stores hydrate.
// hideAsync() is called in onLayout once the root View is measured.
void SplashScreen.preventAutoHideAsync();

// ── Common semantic colour tokens ─────────────────────────────────────────────
const commonCustom = {
  success: '#2ecc71',
  warning: '#f39c12',
  income: '#2ecc71',
  expense: '#e74c3c',
  expenseDeep: '#c0392b',
  accentGreen: '#0e9f6e',
  onBrand: '#ffffff',
};

// ── Paper themes ──────────────────────────────────────────────────────────────
const paperLightTheme = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: '#0f76a8',
    secondary: '#0c628c',
    tertiary: '#2ecc71',
    error: '#e74c3c',
    background: '#f5f8fc',
    surface: '#ffffff',
    surfaceVariant: '#f5f8fc',
    onSurface: '#0d2137',
    onBackground: '#0d2137',
    elevation: {
      ...MD3LightTheme.colors.elevation,
      level0: 'transparent',
      level1: '#ffffff',
      level2: '#f8f9fa',
    },
  },
  customColors: { ...commonCustom },
};

const paperDarkTheme = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: '#4da7d6',
    secondary: '#6db8df',
    tertiary: '#2ecc71',
    error: '#e74c3c',
    background: '#0f1724',
    surface: '#172233',
    surfaceVariant: '#1d2b3e',
    onSurface: '#e6edf3',
    onBackground: '#e6edf3',
    elevation: {
      ...MD3DarkTheme.colors.elevation,
      level0: 'transparent',
      level1: '#172233',
      level2: '#1d2b3e',
    },
  },
  customColors: { ...commonCustom },
};

// ── Navigation themes ─────────────────────────────────────────────────────────
const navLightTheme = {
  ...NavDefaultTheme,
  colors: {
    ...NavDefaultTheme.colors,
    primary: '#0f76a8',
    background: '#f5f8fc',
    card: '#ffffff',
    border: '#d8e0ea',
    text: '#0d2137',
    notification: '#0f76a8',
  },
};

const navDarkTheme = {
  ...NavDarkTheme,
  colors: {
    ...NavDarkTheme.colors,
    primary: '#4da7d6',
    background: '#0f1724',
    card: '#172233',
    border: '#314357',
    text: '#e6edf3',
    notification: '#4da7d6',
  },
};

function App() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  useAppLock();

  // The lock only exists on top of a signed-in session: it covers the unlocked app, and
  // the Login screen is not something a PIN can unlock (#1052).
  const lockActive = useLockStore((s) => s.isLocked);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLocked = isAuthenticated && lockActive;

  // The integration suite's entry point (`e2e/`, debug builds only — see `src/e2e/`): it
  // ends the stored session so the app shows the Login screen, the one start state a
  // device that already has a session could not otherwise reach. `isE2eStartUrl` is false
  // unless `__DEV__`, and it matches one reserved URL, so a release build ignores it.
  useEffect(() => {
    const openE2eStart = (url: string) => {
      if (!isE2eStartUrl(url)) return;
      useLockStore.getState().reset();
      useAuthStore.getState().clearAuth();
    };

    void Linking.getInitialURL().then((url) => {
      if (url) openE2eStart(url);
    });
    const subscription = Linking.addEventListener('url', ({ url }) => openE2eStart(url));
    return () => subscription.remove();
  }, []);

  // Hide the splash screen on first layout.
  // Add any async startup awaits inside this callback before hideAsync()
  // if you need to load fonts / prefetch data before the UI appears.
  const onLayout = useCallback(async () => {
    await SplashScreen.hideAsync();
  }, []);

  // The lock overlay and the API interceptor both live outside the session stack and need
  // to know whether an unlock screen is in front. The focused leaf route is the only honest
  // source for that; AppGate's initial entry is not, because the stack changes routes as the
  // session opens. Published from the container itself so every navigation is covered.
  const publishSessionRoute = useCallback(() => {
    const route = navigationRef.getCurrentRoute() as { name?: string } | undefined;
    setSessionRoute(route?.name ?? null);
  }, []);

  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <QueryClientProvider client={queryClient}>
        <PaperProvider theme={isDark ? paperDarkTheme : paperLightTheme}>
          <SafeAreaProvider>
            <View style={{ flex: 1 }}>
              <NavigationContainer
                ref={navigationRef}
                theme={isDark ? navDarkTheme : navLightTheme}
                onReady={() => {
                  navigationIntegration.registerNavigationContainer(navigationRef);
                  publishSessionRoute();
                }}
                onStateChange={publishSessionRoute}
              >
                <StatusBar style={isDark ? 'light' : 'dark'} />
                <AppGate />
              </NavigationContainer>
              {isLocked && <LockOverlay />}
            </View>
          </SafeAreaProvider>
        </PaperProvider>
      </QueryClientProvider>
    </View>
  );
}

// Sentry.wrap adds an error boundary and performance timing around the root
// component.  It must be the outermost wrapper on the default export.
export default Sentry.wrap(App);
