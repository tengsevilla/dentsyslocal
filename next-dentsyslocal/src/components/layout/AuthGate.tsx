"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";

/**
 * Client half of route protection. The server layout checks that a refresh
 * cookie exists at all; this waits for the cookie to actually be exchanged for
 * an access token and bounces to /login if that fails (expired, revoked, or
 * the API restarted with a new signing secret).
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
        <p className="text-base text-muted-foreground">Just a moment…</p>
      </div>
    );
  }

  return <>{children}</>;
}
