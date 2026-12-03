import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext, isSocio } from "@/lib/session";
import { defaultPathFor } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { MembersClient } from "@/components/members/members-client";
import type { MemberProperty, OrganizationMember, Property } from "@/lib/types";

export default async function MembersPage() {
  const session = await getSessionContext();
  if (!session?.activeOrgId) redirect("/login");
  if (!isSocio(session.activeRole)) redirect(defaultPathFor(session.activeRole));

  const supabase = await createClient();
  const [{ data: members }, { data: properties }, { data: memberProperties }] = await Promise.all([
    supabase
      .from("organization_members")
      .select("*, profile:profiles(*)")
      .eq("organization_id", session.activeOrgId)
      .order("created_at", { ascending: true }),
    supabase
      .from("properties")
      .select("*")
      .eq("organization_id", session.activeOrgId)
      .order("name"),
    supabase
      .from("member_properties")
      .select("*, property:properties!inner(organization_id)")
      .eq("property.organization_id", session.activeOrgId),
  ]);

  return (
    <div>
      <PageHeader title="Miembros" description="Roles y accesos de tu familia a este espacio." />
      <MembersClient
        members={(members ?? []) as unknown as OrganizationMember[]}
        properties={(properties ?? []) as Property[]}
        memberProperties={(memberProperties ?? []) as unknown as MemberProperty[]}
        currentUserId={session.userId}
      />
    </div>
  );
}
