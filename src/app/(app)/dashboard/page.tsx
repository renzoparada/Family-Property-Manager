import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { CashflowChart, type CashflowPoint } from "@/components/charts/cashflow-chart";
import { BalanceChart, type BalancePoint } from "@/components/charts/balance-chart";
import { MonthPicker } from "@/components/dashboard/month-picker";
import { formatCurrency, monthLabel, startOfMonthISO, endOfMonthISO, todayISO } from "@/lib/format";
import type { Account, Expense, Income, Loan, LoanPayment, Reservation, Transaction } from "@/lib/types";

function monthParam(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await getSessionContext();
  if (!session?.activeOrgId) redirect("/login");
  const orgId = session.activeOrgId;

  const { month } = await searchParams;
  const now = new Date();
  const currentMonthParam = monthParam(now);
  const refDate =
    month && /^\d{4}-\d{2}$/.test(month) ? new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1) : now;
  const refMonthParam = monthParam(refDate);
  const isCurrentMonth = refMonthParam === currentMonthParam;

  const supabase = await createClient();
  const [
    { data: reservations },
    { data: expenses },
    { data: incomes },
    { data: loans },
    { data: loanPayments },
    { data: accounts },
    { data: transactions },
    { data: org },
  ] = await Promise.all([
    supabase.from("reservations").select("*").eq("organization_id", orgId),
    supabase.from("expenses").select("*").eq("organization_id", orgId),
    supabase.from("incomes").select("*").eq("organization_id", orgId),
    supabase.from("loans").select("*").eq("organization_id", orgId),
    supabase
      .from("loan_payments")
      .select("*, loan:loans!inner(organization_id)")
      .eq("loan.organization_id", orgId),
    supabase.from("accounts").select("*").eq("organization_id", orgId),
    supabase.from("transactions").select("*").eq("organization_id", orgId),
    supabase.from("organizations").select("*").eq("id", orgId).single(),
  ]);

  const currency = org?.currency ?? "BOB";
  const allReservations = (reservations ?? []) as Reservation[];
  const allExpenses = (expenses ?? []) as Expense[];
  const allIncomes = (incomes ?? []) as Income[];
  const allLoans = (loans ?? []) as Loan[];
  const allLoanPayments = (loanPayments ?? []) as unknown as LoanPayment[];
  const allAccounts = (accounts ?? []) as Account[];
  const allTransactions = (transactions ?? []) as Transaction[];

  const monthStart = startOfMonthISO(refDate);
  const monthEnd = endOfMonthISO(refDate);
  const today = todayISO();

  // "Ingresos" exists alongside Reservas because Reservas is shaped
  // specifically for lodging bookings (check-in/check-out, huésped,
  // plataforma) — a property whose revenue is ticket/shop sales instead
  // of rentals (e.g. ECOPARK) uses Ingresos, which is just money in, no
  // booking semantics. Both count toward the same financial totals.
  const monthIncome =
    allReservations
      .filter((r) => r.status === "pagado" && r.check_in >= monthStart && r.check_in <= monthEnd)
      .reduce((s, r) => s + Number(r.net_amount), 0) +
    allIncomes
      .filter((i) => i.date >= monthStart && i.date <= monthEnd)
      .reduce((s, i) => s + Number(i.amount), 0);

  // Separamos gasto operativo (día a día) de inversión/mejora (herramientas,
  // reparaciones grandes, equipamiento) para que "Ganancia" y "Utilidad
  // acumulada" reflejen la rentabilidad real del negocio, sin que una
  // compra de capital la distorsione.
  const operativeExpenses = allExpenses.filter((e) => e.expense_type !== "inversion");
  const investmentExpenses = allExpenses.filter((e) => e.expense_type === "inversion");

  const monthExpenses = operativeExpenses
    .filter((e) => e.date >= monthStart && e.date <= monthEnd)
    .reduce((s, e) => s + Number(e.amount), 0);

  const monthInvestment = investmentExpenses
    .filter((e) => e.date >= monthStart && e.date <= monthEnd)
    .reduce((s, e) => s + Number(e.amount), 0);

  const monthProfit = monthIncome - monthExpenses;

  const activeReservations = allReservations.filter(
    (r) => r.status !== "cancelado" && r.check_out >= today
  ).length;

  const loanBalance = allLoans.reduce((sum, loan) => {
    const paid = allLoanPayments
      .filter((p) => p.loan_id === loan.id)
      .reduce((s, p) => s + Number(p.amount), 0);
    return sum + (Number(loan.amount) - paid);
  }, 0);

  // The deposit already posted to Caja y bancos when it was received, so
  // what's genuinely still owed is the balance, not the full net amount.
  const pendingReservationsAmount = allReservations
    .filter((r) => r.status === "pendiente")
    .reduce((s, r) => s + Number(r.balance_amount), 0);

  const totalIncome =
    allReservations
      .filter((r) => r.status === "pagado")
      .reduce((s, r) => s + Number(r.net_amount), 0) +
    allIncomes.reduce((s, i) => s + Number(i.amount), 0);
  const totalExpenses = operativeExpenses.reduce((s, e) => s + Number(e.amount), 0);
  const totalInvestment = investmentExpenses.reduce((s, e) => s + Number(e.amount), 0);
  const accumulatedProfit = totalIncome - totalExpenses;

  // Cashflow for the 6 months ending on the selected month.
  const cashflow: CashflowPoint[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(refDate.getFullYear(), refDate.getMonth() - i, 1);
    const start = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
    const ingresos =
      allReservations
        .filter((r) => r.status === "pagado" && r.check_in >= start && r.check_in <= end)
        .reduce((s, r) => s + Number(r.net_amount), 0) +
      allIncomes
        .filter((inc) => inc.date >= start && inc.date <= end)
        .reduce((s, inc) => s + Number(inc.amount), 0);
    const gastos = operativeExpenses
      .filter((e) => e.date >= start && e.date <= end)
      .reduce((s, e) => s + Number(e.amount), 0);
    cashflow.push({ month: monthLabel(d), ingresos, gastos });
  }

  const balances: BalancePoint[] = allAccounts.map((acc) => {
    const moved = allTransactions
      .filter((t) => t.account_id === acc.id)
      .reduce((s, t) => s + Number(t.amount), 0);
    return { name: acc.name, balance: acc.opening_balance + moved };
  });

  // Real cash-on-hand: opening balances + every movement (income, expenses,
  // loans received, investments, manual adjustments). Deliberately different
  // from "Utilidad acumulada" below, which is only reservation income minus
  // expenses — loans and investments fund the business without counting as
  // profit, per how préstamos/inversiones are meant to stay separate from
  // operating income.
  const totalCashBalance = balances.reduce((s, b) => s + b.balance, 0);

  const capitalBalance = allAccounts
    .filter((a) => a.is_capital)
    .reduce((s, a) => {
      const moved = allTransactions
        .filter((t) => t.account_id === a.id)
        .reduce((sum, t) => sum + Number(t.amount), 0);
      return s + a.opening_balance + moved;
    }, 0);
  const operativeBalance = totalCashBalance - capitalBalance;

  const selectedMonthLabel = monthLabel(refDate);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <PageHeader title="Panel" description={org?.name ? `Resumen financiero de ${org.name}` : undefined} />
        <MonthPicker month={refMonthParam} label={selectedMonthLabel} isCurrent={isCurrentMonth} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`Ingresos de ${selectedMonthLabel}`} value={formatCurrency(monthIncome, currency)} accent="income" />
        <StatCard label={`Gastos de ${selectedMonthLabel}`} value={formatCurrency(monthExpenses, currency)} accent="expense" />
        <StatCard
          label={`Ganancia de ${selectedMonthLabel}`}
          value={formatCurrency(monthProfit, currency)}
          accent={monthProfit >= 0 ? "income" : "expense"}
        />
        <StatCard label="Reservas activas" value={String(activeReservations)} accent="accent" />
        <StatCard label="Dinero prestado por familiares" value={formatCurrency(loanBalance, currency)} accent="loan" />
        <StatCard label="Cuentas por cobrar (reservas pendientes)" value={formatCurrency(pendingReservationsAmount, currency)} />
        <StatCard
          label="Utilidad acumulada (operativa)"
          value={formatCurrency(accumulatedProfit, currency)}
          accent={accumulatedProfit >= 0 ? "income" : "expense"}
        />
        <StatCard
          label={`Inversión en mejoras (${selectedMonthLabel})`}
          value={formatCurrency(monthInvestment, currency)}
        />
        <StatCard
          label="Inversión en mejoras (acumulada)"
          value={formatCurrency(totalInvestment, currency)}
        />
        <StatCard
          label="Saldo operativo (caja y bancos)"
          value={formatCurrency(operativeBalance, currency)}
        />
        {capitalBalance !== 0 && (
          <StatCard
            label="Capital resguardado"
            value={formatCurrency(capitalBalance, currency)}
            accent="accent"
          />
        )}
        <StatCard label="Cuentas activas" value={String(allAccounts.length)} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">Flujo de caja (6 meses)</h3>
          <CashflowChart data={cashflow} />
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">Balance por cuenta</h3>
          {balances.length > 0 ? (
            <BalanceChart data={balances} />
          ) : (
            <p className="py-10 text-center text-sm text-[var(--color-muted)]">
              Crea una cuenta en Caja y bancos para ver este gráfico.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
