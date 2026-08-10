"use client";

import { useTheme } from "next-themes";
import { useIsHydrated } from "@/hooks/common/useIsHydrated";
import { cn } from "@/lib/utils";

/**
 * Written options, not a sun/moon toggle and not a bare switch.
 *
 * A picture of a moon does not tell someone who has never used a computer what
 * will happen. "Automatic" stays on the list after a manual choice so there is
 * always a way back to following the device.
 */
const OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Automatic" },
] as const;

export function ThemeControl() {
  const { theme, setTheme } = useTheme();
  const hydrated = useIsHydrated();

  return (
    <div className="px-2 pb-2">
      <p
        className="px-2 pb-1.5 text-sm text-muted-foreground"
        id="theme-control-label"
      >
        Screen colours
      </p>
      <div
        role="group"
        aria-labelledby="theme-control-label"
        className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
      >
        {OPTIONS.map((option) => {
          // Before hydration the stored choice is unknown, so nothing is marked
          // selected rather than briefly marking the wrong one.
          const selected = hydrated && theme === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => setTheme(option.value)}
              className={cn(
                "h-10 rounded-md px-2 text-sm font-medium transition-colors",
                selected
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
