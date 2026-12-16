import { useCallback, useEffect, useMemo } from 'react';
import { useLockStore } from '../store/lockStore';
import {
  createSessionEntryTransition,
  type SessionEntryNavigation,
  type SessionEntryTarget,
} from './sessionEntryTransition';

export type { SessionEntryNavigation, SessionEntryTarget } from './sessionEntryTransition';

/**
 * Screen-facing wrapper around the session-entry transition.
 *
 * The transition itself is deliberately outside React: it owns waiting for the foreground
 * and the focused navigator, the single-flight rule and the confirmation of the reset. This
 * hook only supplies the mount lifetime (`cancel` on unmount) and keeps the failure callback
 * current without rebuilding the transition: the callback commonly closes over a translation
 * function, which can change identity on a re-render while a transition is in flight.
 */
export function useSessionEntry(
  navigation: SessionEntryNavigation,
  onFailure?: () => void,
): { enter: (target: SessionEntryTarget) => void } {
  const setUnlocked = useLockStore((state) => state.setUnlocked);
  const transition = useMemo(
    () => createSessionEntryTransition({
      navigation,
      setUnlocked,
    }),
    [navigation, setUnlocked],
  );

  useEffect(() => {
    transition.setOnFailure(onFailure);
  }, [transition, onFailure]);

  useEffect(() => () => transition.cancel(), [transition]);

  const enter = useCallback(
    (target: SessionEntryTarget) => {
      void transition.enter(target);
    },
    [transition],
  );

  return { enter };
}
