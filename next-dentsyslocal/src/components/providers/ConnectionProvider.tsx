"use client";

import { useEffect, useSyncExternalStore } from "react";
import { apiBaseUrl } from "@/lib/api/baseUrl";
import {
  getConnectionStatus,
  getServerConnectionStatus,
  reportReachable,
  reportUnreachable,
  subscribeConnection,
  type ConnectionStatus,
} from "@/lib/api/connection";

const POLL_MS = 3000;

export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(
    subscribeConnection,
    getConnectionStatus,
    getServerConnectionStatus,
  );
}

/**
 * Watches whether the clinic PC is answering, and heals without the user doing
 * anything.
 *
 * `/health` is unauthenticated, so it still answers when the session has
 * expired — which matters, because "signed out" and "PC is off" must not look
 * the same to someone who cannot tell the difference.
 */
export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const status = useConnectionStatus();

  // Poll only while disconnected. When it is up, real traffic is the signal and
  // a background poll every three seconds would be pure noise on clinic wifi.
  useEffect(() => {
    if (status !== "offline") return;

    let cancelled = false;

    async function probe() {
      try {
        const res = await fetch(`${apiBaseUrl()}/health`, { cache: "no-store" });
        if (!cancelled && res.ok) reportReachable();
      } catch {
        // Still down. The interval will try again.
      }
    }

    const timer = setInterval(probe, POLL_MS);
    void probe();

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [status]);

  // The device dropping off wifi is worth reacting to immediately rather than
  // waiting for the user's next save to fail.
  useEffect(() => {
    function handleOffline() {
      reportUnreachable();
    }
    function handleOnline() {
      // Back on a network, but that does not prove the clinic PC is up — let
      // the poll confirm rather than clearing the banner optimistically.
      void fetch(`${apiBaseUrl()}/health`, { cache: "no-store" })
        .then((res) => {
          if (res.ok) reportReachable();
        })
        .catch(() => {});
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  return <>{children}</>;
}
