"use client";

import { useState } from "react";
import { InvestmentsClient } from "@/components/investments/investments-client";
import { ExpensesClient } from "@/components/expenses/expenses-client";
import type {
  Account,
  Environment,
  Expense,
  ExpenseCategory,
  Investment,
  OrganizationMember,
  Property,
} from "@/lib/types";

export function InversionClient({
  investments,
  expenses,
  properties,
  environments,
  accounts,
  expenseCategories,
  members,
  expenseAttachmentCounts,
  convertedExpenseIds,
  currency,
  canWrite,
  isAdmin,
}: {
  investments: Investment[];
  expenses: Expense[];
  properties: Property[];
  environments: Environment[];
  accounts: Account[];
  expenseCategories: ExpenseCategory[];
  members: OrganizationMember[];
  expenseAttachmentCounts: Record<string, number>;
  convertedExpenseIds: string[];
  currency: string;
  canWrite: boolean;
  isAdmin: boolean;
}) {
  const [tab, setTab] = useState<"aportes" | "gastos">("aportes");

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <button
          onClick={() => setTab("aportes")}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
            tab === "aportes"
              ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              : "bg-[var(--color-subtle)] text-[var(--color-muted)]"
          }`}
        >
          Aportes de capital (ingresos)
        </button>
        <button
          onClick={() => setTab("gastos")}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
            tab === "gastos"
              ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              : "bg-[var(--color-subtle)] text-[var(--color-muted)]"
          }`}
        >
          Gastos de inversión (egresos)
        </button>
      </div>

      {tab === "aportes" ? (
        <InvestmentsClient
          investments={investments}
          members={members}
          properties={properties}
          accounts={accounts}
          currency={currency}
          canWrite={canWrite}
          isAdmin={isAdmin}
        />
      ) : (
        <ExpensesClient
          expenses={expenses}
          properties={properties}
          environments={environments}
          accounts={accounts}
          categories={expenseCategories}
          members={members}
          attachmentCounts={expenseAttachmentCounts}
          convertedExpenseIds={convertedExpenseIds}
          currency={currency}
          canWrite={canWrite}
          defaultExpenseType="inversion"
        />
      )}
    </div>
  );
}
