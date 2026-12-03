import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { ReportsClient } from "@/components/reports/reports-client";
import type {
  Expense,
  ExpenseCategory,
  Income,
  Investment,
  Loan,
  OrganizationMember,
  Property,
  Reservation,
} from "@/lib/types";

export default async function ReportsPage() {
  const session = await getSessionContext();
  if (!session?.activeOrgId) redirect("/login");
  const orgId = session.activeOrgId;

  const supabase = await createClient();
  const [
    { data: reservations },
    { data: expenses },
    { data: incomes },
    { data: investments },
    { data: loans },
    { data: properties },
    { data: categories },
    { data: members },
    { data: org },
  ] = await Promise.all([
    supabase.from("reservations").select("*").eq("organization_id", orgId),
    supabase.from("expenses").select("*").eq("organization_id", orgId),
    supabase.from("incomes").select("*").eq("organization_id", orgId),
    supabase.from("investments").select("*").eq("organization_id", orgId),
    supabase.from("loans").select("*").eq("organization_id", orgId),
    supabase.from("properties").select("*").eq("organization_id", orgId),
    supabase.from("expense_categories").select("*").eq("organization_id", orgId),
    supabase.from("organization_members").select("*, profile:profiles(*)").eq("organization_id", orgId),
    supabase.from("organizations").select("*").eq("id", orgId).single(),
  ]);

  let visibleProperties = (properties ?? []) as Property[];
  let visibleReservations = (reservations ?? []) as Reservation[];
  let visibleExpenses = (expenses ?? []) as Expense[];
  let visibleIncomes = (incomes ?? []) as Income[];
  let visibleInvestments = (investments ?? []) as Investment[];
  let visibleLoans = (loans ?? []) as Loan[];

  // El rol "admin" solo ve Reportes de las propiedades en las que un
  // socio lo haya agregado explícitamente (Miembros → Propiedades
  // asignadas), y no la exposición financiera de otros socios.
  const isRestrictedAdmin = session.activeRole === "admin";
  if (isRestrictedAdmin) {
    const { data: assignments } = session.activeMemberId
      ? await supabase
          .from("member_properties")
          .select("property_id")
          .eq("member_id", session.activeMemberId)
      : { data: [] as { property_id: string }[] };
    const allowedPropertyIds = new Set((assignments ?? []).map((a) => a.property_id));

    visibleProperties = visibleProperties.filter((p) => allowedPropertyIds.has(p.id));
    visibleReservations = visibleReservations.filter((r) => allowedPropertyIds.has(r.property_id));
    visibleExpenses = visibleExpenses.filter((e) => allowedPropertyIds.has(e.property_id));
    visibleIncomes = visibleIncomes.filter((i) => allowedPropertyIds.has(i.property_id));
    visibleInvestments = [];
    visibleLoans = [];
  }

  return (
    <div>
      <PageHeader title="Reportes" description="Analiza tu operación por propiedad, categoría, persona y plataforma." />
      <ReportsClient
        reservations={visibleReservations}
        expenses={visibleExpenses}
        incomes={visibleIncomes}
        investments={visibleInvestments}
        loans={visibleLoans}
        properties={visibleProperties}
        categories={(categories ?? []) as ExpenseCategory[]}
        members={(members ?? []) as unknown as OrganizationMember[]}
        currency={org?.currency ?? "BOB"}
        canExport={!isRestrictedAdmin}
      />
    </div>
  );
}
