import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useNotificationActivationGate } from '../useNotificationActivationGate';

jest.mock('../usePushNotifications', () => ({
  syncNotificationActivation: jest.fn(),
  requestNotificationPermissionAndRegister: jest.fn(),
}));

const push = jest.requireMock('../usePushNotifications') as {
  syncNotificationActivation: jest.Mock;
  requestNotificationPermissionAndRegister: jest.Mock;
};

describe('useNotificationActivationGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    push.syncNotificationActivation.mockResolvedValue({ ok: true });
    push.requestNotificationPermissionAndRegister.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('checks the real delivery state without opening the OS permission dialog', async () => {
    push.syncNotificationActivation.mockResolvedValue({
      ok: false,
      issue: 'permission-askable',
    });

    const { result } = await renderHook(() => useNotificationActivationGate());

    await act(async () => {
      await Promise.resolve();
    });

    expect(push.syncNotificationActivation).toHaveBeenCalledTimes(1);
    expect(push.requestNotificationPermissionAndRegister).not.toHaveBeenCalled();
    expect(result.current.visible).toBe(true);
    expect(result.current.issue).toBe('permission-askable');
  });

  it('stays open while checking, then disappears when notifications already work', async () => {
    let finish: (value: { ok: true }) => void = () => {};
    push.syncNotificationActivation.mockReturnValue(new Promise((resolve) => {
      finish = resolve;
    }));

    const { result } = await renderHook(() => useNotificationActivationGate());

    expect(result.current.visible).toBe(true);
    expect(result.current.checking).toBe(true);

    await act(async () => {
      finish({ ok: true });
    });

    expect(result.current.visible).toBe(false);
  });

  it('asks for permission only when the customer presses the action', async () => {
    push.syncNotificationActivation.mockResolvedValue({
      ok: false,
      issue: 'permission-askable',
    });

    const { result } = await renderHook(() => useNotificationActivationGate());
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await result.current.activate();
    });

    expect(push.requestNotificationPermissionAndRegister).toHaveBeenCalledTimes(1);
    expect(push.requestNotificationPermissionAndRegister).toHaveBeenCalledWith({
      allowPermissionRequest: true,
    });
    expect(result.current.visible).toBe(false);
  });

  it('reports a cause that needs the phone settings without retrying registration', async () => {
    push.syncNotificationActivation.mockResolvedValue({
      ok: false,
      issue: 'channel-off',
    });

    const { result } = await renderHook(() => useNotificationActivationGate());
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.issue).toBe('channel-off');
    expect(push.requestNotificationPermissionAndRegister).not.toHaveBeenCalled();
  });

  it('rechecks when the app returns from the phone settings', async () => {
    let listener: ((state: string) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
      listener = callback as (state: string) => void;
      return { remove };
    });
    push.syncNotificationActivation
      .mockResolvedValueOnce({ ok: false, issue: 'alerts-off' })
      .mockResolvedValueOnce({ ok: true });

    const { result } = await renderHook(() => useNotificationActivationGate());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.issue).toBe('alerts-off');

    await act(async () => {
      listener?.('active');
    });

    expect(push.syncNotificationActivation).toHaveBeenCalledTimes(2);
    expect(result.current.visible).toBe(false);
  });

  it('skips only for this mounted session', async () => {
    push.syncNotificationActivation.mockResolvedValue({
      ok: false,
      issue: 'permission-blocked',
    });

    const first = await renderHook(() => useNotificationActivationGate());
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      first.result.current.skip();
    });
    expect(first.result.current.visible).toBe(false);
    await first.unmount();

    const second = await renderHook(() => useNotificationActivationGate());
    await act(async () => {
      await Promise.resolve();
    });

    expect(second.result.current.visible).toBe(true);
    expect(push.syncNotificationActivation).toHaveBeenCalledTimes(2);
  });
});
