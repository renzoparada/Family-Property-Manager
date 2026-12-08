import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext, canWrite } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { OperacionClient } from "@/components/operacion/operacion-client";
import type {
  Account,
  Environment,
  Expense,
  ExpenseCategory,
  Income,
  IncomeCategory,
  OrganizationMember,
  Property,
} from "@/lib/types";

export default async function OperacionPage() {
  const session = await getSessionContext();
  if (!session?.activeOrgId) redirect("/login");
  const orgId = session.activeOrgId;

  const supabase = await createClient();
  const [
    { data: incomes },
    { data: expenses },
    { data: properties },
    { data: environments },
    { data: accounts },
    { data: incomeCategories },
    { data: expenseCategories },
    { data: org },
    { data: members },
    { data: incomeAttachments },
    { data: expenseAttachments },
    { data: assetLinks },
  ] = await Promise.all([
    supabase
      .from("incomes")
      .select("*")
      .eq("organization_id", orgId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("expenses")
      .select("*")
      .eq("organization_id", orgId)
      .eq("expense_type", "operativo")
      .order("date", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase.from("properties").select("*").eq("organization_id", orgId).eq("is_active", true).order("name"),
    supabase
      .from("environments")
      .select("*, property:properties!inner(organization_id)")
      .eq("property.organization_id", orgId),
    supabase.from("accounts").select("*").eq("organization_id", orgId).eq("is_active", true),
    supabase.from("income_categories").select("*").eq("organization_id", orgId).order("name"),
    supabase.from("expense_categories").select("*").eq("organization_id", orgId).order("name"),
    supabase.from("organizations").select("*").eq("id", orgId).single(),
    supabase.from("organization_members").select("*, profile:profiles(*)").eq("organization_id", orgId),
    supabase.from("attachments").select("entity_id").eq("organization_id", orgId).eq("entity_type", "income"),
    supabase.from("attachments").select("entity_id").eq("organization_id", orgId).eq("entity_type", "expense"),
    supabase.from("assets").select("source_expense_id").eq("organization_id", orgId).not("source_expense_id", "is", null),
  ]);

  const incomeAttachmentCounts: Record<string, number> = {};
  for (const a of incomeAttachments ?? []) {
    incomeAttachmentCounts[a.entity_id] = (incomeAttachmentCounts[a.entity_id] ?? 0) + 1;
  }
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
        title="Operación"
        description="Ingresos y gastos del día a día del negocio — la caja que mide la rentabilidad operativa."
      />
      <OperacionClient
        incomes={(incomes ?? []) as Income[]}
        expenses={(expenses ?? []) as Expense[]}
        properties={(properties ?? []) as Property[]}
        environments={(environments ?? []) as unknown as Environment[]}
        accounts={(accounts ?? []) as Account[]}
        incomeCategories={(incomeCategories ?? []) as IncomeCategory[]}
        expenseCategories={(expenseCategories ?? []) as ExpenseCategory[]}
        members={(members ?? []) as unknown as OrganizationMember[]}
        incomeAttachmentCounts={incomeAttachmentCounts}
        expenseAttachmentCounts={expenseAttachmentCounts}
        convertedExpenseIds={convertedExpenseIds}
        currency={org?.currency ?? "BOB"}
        canWrite={canWrite(session.activeRole)}
      />
    </div>
  );
}
