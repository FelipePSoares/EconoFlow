import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import i18n from '../i18n';
import { useAuthStore } from '../store/authStore';
import { useProjectStore } from '../store/projectStore';
import { useLockStore } from '../store/lockStore';
import { addBreadcrumb } from '../monitoring/sentry';
import { queryClient } from './queryClient';
import { isSessionOnUnlockScreen } from '../navigation/sessionRoute';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://localhost:7003';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

let isRefreshing = false;
let failedQueue: {
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}[] = [];

const processQueue = (error: unknown, token: string | null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (token) resolve(token);
    else reject(error);
  });
  failedQueue = [];
};

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers['Accept-Language'] = i18n.language ?? 'en';
  config.headers['X-Client-Type'] = 'mobile';
  // Breadcrumb: method + URL only — never the body or the auth token.
  addBreadcrumb(
    `${(config.method ?? 'GET').toUpperCase()} ${config.url ?? ''}`,
    'http',
    { method: (config.method ?? 'GET').toUpperCase(), url: config.url },
  );
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status !== 401 || originalRequest._retry) {
      // Record non-401 HTTP failures (and exhausted 401 retries) as breadcrumbs.
      // Status code + URL only — no response body, no financial data.
      if (error.response?.status) {
        addBreadcrumb(
          `HTTP ${error.response.status} ${originalRequest?.url ?? ''}`,
          'http',
          { status: error.response.status, url: originalRequest?.url },
        );
      }
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({
          resolve: (token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            resolve(apiClient(originalRequest));
          },
          reject,
        });
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    const { refreshToken, setTokens, clearAuth } = useAuthStore.getState();
    const { clearProject } = useProjectStore.getState();

    // A lock screen in front is the app saying "this customer is still signed in — prove it".
    // Ending the session from under it is what the mobile end-to-end suite's restart cases hit:
    // the biometric gate asks the sensor on a relaunch, a background request 401s meanwhile but
    // its refresh is refused, `clearAuth()` runs, and the gate unmounts while the system dialog
    // is still open — so the app never opens. The request still fails for its caller; the
    // session is left for the customer to unlock, which is the only thing that can end it.
    // The route tells us about the opening screens; the overlay is not a route, so the lock
    // itself is the other half of "a lock screen is in front". A refresh that fails while the
    // in-app lock is asking for the customer must not replace that lock with Login.
    const keepSession = isSessionOnUnlockScreen() || useLockStore.getState().isLocked;

    if (!refreshToken) {
      isRefreshing = false;
      queryClient.clear();
      if (!keepSession) {
        clearAuth();
        clearProject();
      }
      return Promise.reject(error);
    }

    try {
      const response = await axios.post<{ accessToken: string; refreshToken: string }>(
        `${API_BASE_URL}/api/AccessControl/mobile/refresh-token`,
        {
          accessToken: useAuthStore.getState().accessToken,
          refreshToken,
        }
      );

      const { accessToken: newAccessToken, refreshToken: newRefreshToken } = response.data;
      setTokens(newAccessToken, newRefreshToken);
      processQueue(null, newAccessToken);
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return apiClient(originalRequest);
    } catch (refreshError) {
      processQueue(refreshError, null);
      queryClient.clear();
      // The data is stale either way, so the cache is dropped above; the *session* waits for
      // the unlock to finish (see `keepSession`).
      if (!keepSession) {
        clearAuth();
        clearProject();
      }
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  }
);
