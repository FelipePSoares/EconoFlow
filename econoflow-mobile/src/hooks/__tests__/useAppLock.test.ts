import { act, renderHook } from '@testing-library/react-native';
import { useAppLock } from '../useAppLock';
import { useLockStore } from '../../store/lockStore';

let mockAppStateListener: ((state: string) => void) | null = null;
const mockRemove = jest.fn();

jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: {
    currentState: 'active',
    addEventListener: jest.fn((_event: string, listener: (state: string) => void) => {
      mockAppStateListener = listener;
      return { remove: mockRemove };
    }),
  },
}));

const FIVE_MINUTES = 5 * 60 * 1000;

describe('useAppLock', () => {
  beforeEach(() => {
    useLockStore.setState({ lastBackgroundTimestamp: null, isLocked: false });
    jest.restoreAllMocks();
    mockRemove.mockClear();
    mockAppStateListener = null;
  });

  it('records the background timestamp when the app leaves the foreground', async () => {
    const now = 1_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(now);
    await renderHook(() => useAppLock());

    await act(async () => { mockAppStateListener?.('background'); });

    expect(useLockStore.getState().lastBackgroundTimestamp).toBe(now);
    expect(useLockStore.getState().isLocked).toBe(false);
  });

  it('locks the app when it returns to the foreground after 5 minutes', async () => {
    const now = 1_000_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    await renderHook(() => useAppLock());

    await act(async () => { mockAppStateListener?.('background'); });
    clock.mockReturnValue(now + FIVE_MINUTES);
    await act(async () => { mockAppStateListener?.('active'); });

    expect(useLockStore.getState().isLocked).toBe(true);
  });

  it('does not lock the app when it returns before 5 minutes', async () => {
    const now = 1_000_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    await renderHook(() => useAppLock());

    await act(async () => { mockAppStateListener?.('background'); });
    clock.mockReturnValue(now + 60 * 1000);
    await act(async () => { mockAppStateListener?.('active'); });

    expect(useLockStore.getState().isLocked).toBe(false);
  });

  it('treats the inactive state as leaving the foreground', async () => {
    const now = 1_000_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    await renderHook(() => useAppLock());

    await act(async () => { mockAppStateListener?.('inactive'); });
    expect(useLockStore.getState().lastBackgroundTimestamp).toBe(now);

    clock.mockReturnValue(now + FIVE_MINUTES);
    await act(async () => { mockAppStateListener?.('active'); });

    expect(useLockStore.getState().isLocked).toBe(true);
  });

  it('does not reset the background timestamp when the app goes from background to inactive', async () => {
    const now = 1_000_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    await renderHook(() => useAppLock());

    await act(async () => { mockAppStateListener?.('background'); });
    clock.mockReturnValue(now + 4 * 60 * 1000);
    await act(async () => { mockAppStateListener?.('inactive'); });

    expect(useLockStore.getState().lastBackgroundTimestamp).toBe(now);

    clock.mockReturnValue(now + FIVE_MINUTES);
    await act(async () => { mockAppStateListener?.('active'); });

    expect(useLockStore.getState().isLocked).toBe(true);
  });

  it('ignores an active to active event', async () => {
    await renderHook(() => useAppLock());

    await act(async () => { mockAppStateListener?.('active'); });

    expect(useLockStore.getState().lastBackgroundTimestamp).toBeNull();
    expect(useLockStore.getState().isLocked).toBe(false);
  });

  it('removes the AppState listener on unmount', async () => {
    const { unmount } = await renderHook(() => useAppLock());

    await unmount();

    expect(mockRemove).toHaveBeenCalled();
  });
});
