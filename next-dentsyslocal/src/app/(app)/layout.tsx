import { redirect } from "next/navigation";
import { AuthGate } from "@/components/layout/AuthGate";
import { Shell } from "@/components/layout/Shell";
import { getSession } from "@/lib/auth/session";

/**
 * Cache Components validates that a route renders instantly. Every route under
 * (app) is gated on a cookie read, so it is allowed to block by definition —
 * there is no prerenderable shell for a page whose first question is "is this
 * person logged in". Reading a cookie is header parsing, not IO, so the block
 * costs nothing measurable.
 */
export const instant = false;

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <Shell>
      <AuthGate>{children}</AuthGate>
    </Shell>
  );
}
