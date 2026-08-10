"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False during server render and the first client render, true afterwards.
 *
 * Used where the rendered output depends on something only the browser knows —
 * the resolved colour theme, for instance. `useSyncExternalStore` gets this
 * from React's own server/client snapshot split rather than a `setState` inside
 * an effect, which would trigger the cascading-render lint rule.
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
