"use client";

import { useEffect, useState } from "react";

/**
 * Patient search runs server-side against 14,497 rows, so every keystroke must
 * not become a query. 300ms is short enough to feel immediate to staff typing
 * a surname between patients.
 */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
