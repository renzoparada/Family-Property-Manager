import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/session";
import { defaultPathFor } from "@/lib/permissions";

export default async function Home() {
  const session = await getSessionContext();

  if (!session) redirect("/login");
  if (session.memberships.length === 0) redirect("/onboarding");
  redirect(defaultPathFor(session.activeRole));
}
