"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CircleAlert, Eye, EyeOff, Loader2, Smile } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConnectionBanner } from "@/components/layout/ConnectionBanner";
import { useAuth } from "@/components/providers/AuthProvider";
import { ApiError } from "@/lib/api/apiClient";
import { CLINIC } from "@/lib/clinic";
import { explainError } from "@/lib/errors";

const LoginSchema = z.object({
  username: z.string().trim().min(1, "Please type your username."),
  password: z.string().min(1, "Please type your password."),
});

export function LoginPage() {
  const { status, signIn } = useAuth();
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // A staff member who is still signed in should never be shown a login form.
  useEffect(() => {
    if (status === "authenticated") router.replace("/");
  }, [status, router]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    // The form is the source of truth — see the note on the inputs below.
    const fields = new FormData(event.currentTarget);
    const parsed = LoginSchema.safeParse({
      username: String(fields.get("username") ?? ""),
      password: String(fields.get("password") ?? ""),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check what you typed.");
      return;
    }

    setSubmitting(true);
    try {
      await signIn(parsed.data.username, parsed.data.password);
      router.replace("/");
    } catch (err) {
      setError(describeSignInFailure(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Also here, not just inside the app: if the clinic PC is unreachable
          the session cannot be restored and staff are dropped on this screen,
          where "wrong password" and "the computer is off" would otherwise look
          identical. */}
      <ConnectionBanner />

      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Identity panel. This is the first thing anyone sees each morning, so
            it says whose system this is rather than opening on a bare form. */}
        <section className="flex flex-col justify-center bg-brand-panel px-6 py-10 text-brand-panel-foreground sm:px-10 sm:py-14 lg:w-[44%] lg:px-14 lg:py-20">
          <div className="mx-auto w-full max-w-md">
            <span
              className="inline-flex size-14 items-center justify-center rounded-2xl bg-brand-panel-foreground/15 ring-1 ring-brand-panel-foreground/25 sm:size-16"
              aria-hidden
            >
              <Smile className="size-8 sm:size-9" />
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight sm:mt-7 sm:text-5xl">
              {CLINIC.name}
            </h1>
            <p className="mt-4 text-lg sm:text-xl">
              Patient records, appointments and payments, all kept here on the
              clinic computer.
            </p>
          </div>
        </section>

        <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8 sm:py-14">
          <div className="w-full max-w-md">
            <h2 className="text-3xl font-semibold tracking-tight">Sign in</h2>
            <p className="mt-2 text-base text-muted-foreground">
              Use the username and password for this clinic.
            </p>

            {/**
             * These inputs are deliberately uncontrolled.
             *
             * This page is the one people land on cold — from a bookmark, on a
             * tablet waking up on clinic wifi — so there is a real window
             * between the HTML arriving and React hydrating. Anything typed in
             * that window never reaches an onChange handler, and a controlled
             * input then overwrites the visible characters with its own empty
             * state on the first render. The person watches their username
             * vanish, or worse, submits and is told they did not type one.
             *
             * Uncontrolled, the DOM keeps what was typed and the form is read
             * on submit. Nothing here needs the values before then.
             */}
            <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-6">
              <div className="grid gap-2">
                <Label htmlFor="username" className="text-base font-medium">
                  Username
                </Label>
                <Input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoFocus
                  autoCapitalize="none"
                  spellCheck={false}
                  className="h-14 text-base"
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="password" className="text-base font-medium">
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="h-14 pr-28 text-base"
                  />
                  {/* A word, not just an eye. Someone who cannot tell a typo
                      from a wrong password is exactly who needs this, and an
                      icon alone does not tell them what it does. */}
                  <Button
                    type="button"
                    variant="ghost"
                    aria-pressed={showPassword}
                    className="absolute right-1.5 top-1.5 h-11 gap-1.5 px-3 text-base"
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden />
                    ) : (
                      <Eye className="size-4" aria-hidden />
                    )}
                    {showPassword ? "Hide" : "Show"}
                  </Button>
                </div>
              </div>

              {error ? (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border-2 border-destructive/40 bg-destructive/10 px-3 py-2.5 text-base font-medium text-destructive"
                >
                  <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                className="h-14 gap-2 text-lg"
                disabled={submitting}
              >
                {submitting ? (
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                ) : null}
                Sign in
              </Button>
            </form>

            <p className="mt-8 text-base text-muted-foreground">
              If you cannot sign in, ask whoever looks after the clinic computer.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * Sign-in has failure modes that must not read the same.
 *
 * Being locked out looks identical to a wrong password unless it is called out,
 * and someone who thinks they mistyped will keep trying — which is what extends
 * the lockout.
 */
function describeSignInFailure(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return "That username or password is not right. Please try again.";
    }
    if (err.status === 429) {
      return "Too many sign-in attempts. Signing in is locked for a few minutes. Please wait, then try again — the password may still be correct.";
    }
  }
  return explainError(err);
}
