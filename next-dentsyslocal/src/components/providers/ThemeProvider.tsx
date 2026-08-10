"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Applies the `.dark` class to <html>. Without this the theme's entire dark
 * palette is unreachable — the variables exist but nothing ever switches to
 * them.
 *
 * Defaults to following the device, because staff should not have to know what
 * a colour theme is to get a readable screen; the sidebar control is there for
 * whoever wants to override it, and the choice persists on that device.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
