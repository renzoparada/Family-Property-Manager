"use client";

import { useState } from "react";
import { IncomeClient } from "@/components/income/income-client";
import { ExpensesClient } from "@/components/expenses/expenses-client";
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

export function OperacionClient({
  incomes,
  expenses,
  properties,
  environments,
  accounts,
  incomeCategories,
  expenseCategories,
  members,
  incomeAttachmentCounts,
  expenseAttachmentCounts,
  convertedExpenseIds,
  currency,
  canWrite,
}: {
  incomes: Income[];
  expenses: Expense[];
  properties: Property[];
  environments: Environment[];
  accounts: Account[];
  incomeCategories: IncomeCategory[];
  expenseCategories: ExpenseCategory[];
  members: OrganizationMember[];
  incomeAttachmentCounts: Record<string, number>;
  expenseAttachmentCounts: Record<string, number>;
  convertedExpenseIds: string[];
  currency: string;
  canWrite: boolean;
}) {
  const [tab, setTab] = useState<"ingresos" | "gastos">("ingresos");

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <button
          onClick={() => setTab("ingresos")}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
            tab === "ingresos"
              ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              : "bg-[var(--color-subtle)] text-[var(--color-muted)]"
          }`}
        >
          Ingresos
        </button>
        <button
          onClick={() => setTab("gastos")}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
            tab === "gastos"
              ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              : "bg-[var(--color-subtle)] text-[var(--color-muted)]"
          }`}
        >
          Gastos
        </button>
      </div>

      {tab === "ingresos" ? (
        <IncomeClient
          incomes={incomes}
          properties={properties}
          environments={environments}
          accounts={accounts}
          categories={incomeCategories}
          members={members}
          attachmentCounts={incomeAttachmentCounts}
          currency={currency}
          canWrite={canWrite}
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
        />
      )}
    </div>
  );
}
