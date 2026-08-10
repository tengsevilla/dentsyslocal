/**
 * Reachability of the clinic PC, as observed by real requests.
 *
 * Deliberately a plain module store rather than React state: `apiClient` is the
 * thing that finds out the PC has gone away, and it must be able to report that
 * without being a component or importing React.
 *
 * "Offline" here means the clinic PC did not answer at all. A 4xx or 5xx is the
 * opposite — the PC answered — and must never raise the banner, or staff learn
 * to ignore it.
 */
export type ConnectionStatus = "online" | "offline";

let status: ConnectionStatus = "online";
const listeners = new Set<() => void>();

export function getConnectionStatus(): ConnectionStatus {
  return status;
}

/** Server snapshot: never render the banner in server-side HTML. */
export function getServerConnectionStatus(): ConnectionStatus {
  return "online";
}

export function subscribeConnection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function set(next: ConnectionStatus) {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
}

export function reportReachable() {
  set("online");
}

export function reportUnreachable() {
  set("offline");
}
