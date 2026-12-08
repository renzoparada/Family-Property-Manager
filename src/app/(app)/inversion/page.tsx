import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext, canWrite, isSocio } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { InversionClient } from "@/components/inversion/inversion-client";
import type {
  Account,
  Environment,
  Expense,
  ExpenseCategory,
  Investment,
  OrganizationMember,
  Property,
} from "@/lib/types";

export default async function InversionPage() {
  const session = await getSessionContext();
  if (!session?.activeOrgId) redirect("/login");
  const orgId = session.activeOrgId;

  const supabase = await createClient();
  const [
    { data: investments },
    { data: expenses },
    { data: properties },
    { data: environments },
    { data: accounts },
    { data: expenseCategories },
    { data: org },
    { data: members },
    { data: expenseAttachments },
    { data: assetLinks },
  ] = await Promise.all([
    supabase
      .from("investments")
      .select("*")
      .eq("organization_id", orgId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("expenses")
      .select("*")
      .eq("organization_id", orgId)
      .eq("expense_type", "inversion")
      .order("date", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase.from("properties").select("*").eq("organization_id", orgId).order("name"),
    supabase
      .from("environments")
      .select("*, property:properties!inner(organization_id)")
      .eq("property.organization_id", orgId),
    supabase.from("accounts").select("*").eq("organization_id", orgId).eq("is_active", true),
    supabase.from("expense_categories").select("*").eq("organization_id", orgId).order("name"),
    supabase.from("organizations").select("*").eq("id", orgId).single(),
    supabase.from("organization_members").select("*, profile:profiles(*)").eq("organization_id", orgId),
    supabase.from("attachments").select("entity_id").eq("organization_id", orgId).eq("entity_type", "expense"),
    supabase.from("assets").select("source_expense_id").eq("organization_id", orgId).not("source_expense_id", "is", null),
  ]);

  const expenseAttachmentCounts: Record<string, number> = {};
  for (const a of expenseAttachments ?? []) {
    expenseAttachmentCounts[a.entity_id] = (expenseAttachmentCounts[a.entity_id] ?? 0) + 1;
  }
  const convertedExpenseIds = (assetLinks ?? [])
    .map((a) => a.source_expense_id)
    .filter((id): id is string => Boolean(id));

  return (
    <div>
      <PageHeader
        title="Inversión"
        description="Capital: aportes de los socios y gastos de mejora/equipamiento — separado de la operación diaria."
      />
      <InversionClient
        investments={(investments ?? []) as Investment[]}
        expenses={(expenses ?? []) as Expense[]}
        properties={(properties ?? []) as Property[]}
        environments={(environments ?? []) as unknown as Environment[]}
        accounts={(accounts ?? []) as Account[]}
        expenseCategories={(expenseCategories ?? []) as ExpenseCategory[]}
        members={(members ?? []) as unknown as OrganizationMember[]}
        expenseAttachmentCounts={expenseAttachmentCounts}
        convertedExpenseIds={convertedExpenseIds}
        currency={org?.currency ?? "BOB"}
        canWrite={canWrite(session.activeRole)}
        isAdmin={isSocio(session.activeRole)}
      />
    </div>
  );
}
