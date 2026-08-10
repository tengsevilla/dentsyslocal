"use client";

import { WifiOff } from "lucide-react";
import { useConnectionStatus } from "@/components/providers/ConnectionProvider";

/**
 * Persistent and not dismissable, on purpose.
 *
 * Without it a dropped connection fails silently: someone adds a treatment,
 * sees nothing happen, and assumes it saved. The wording has to carry three
 * things — that it is broken, that their work did not save, and what to check —
 * because nobody here is going to open a console.
 */
export function ConnectionBanner() {
  const status = useConnectionStatus();
  if (status === "online") return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex items-start gap-3 border-b-2 border-destructive bg-destructive/10 px-4 py-3 text-destructive sm:px-6"
    >
      <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="text-base font-semibold">
          Not connected to the clinic computer
        </p>
        <p className="text-base">
          Anything you type now will not be saved. Check the clinic computer is
          switched on and that this device is connected to the clinic wifi. This
          message will disappear on its own once the connection is back.
        </p>
      </div>
    </div>
  );
}
