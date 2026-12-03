import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSessionContext } from "@/lib/session";
import { canAccessPath, defaultPathFor } from "@/lib/permissions";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSessionContext();

  if (!session) redirect("/login");
  if (session.memberships.length === 0) redirect("/onboarding");

  const pathname = (await headers()).get("x-pathname") ?? "/dashboard";
  if (!canAccessPath(session.activeRole, pathname)) {
    redirect(defaultPathFor(session.activeRole));
  }

  return (
    <AppShell
      role={session.activeRole}
      memberships={session.memberships}
      activeOrgId={session.activeOrgId}
      userEmail={session.email}
    >
      {children}
    </AppShell>
  );
}
