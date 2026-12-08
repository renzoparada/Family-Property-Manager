"use client";

import { useMemo, useState, useTransition } from "react";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { AttachmentUploader } from "@/components/ui/attachment-uploader";
import { AssetForm } from "@/components/assets/asset-form";
import { formatCurrency, formatDate, startOfMonthISO, endOfMonthISO, todayISO } from "@/lib/format";
import { useAttachments } from "@/lib/use-attachments";
import {
  createExpense,
  updateExpense,
  deleteExpense,
  createExpenseCategory,
} from "@/lib/actions/expenses";
import { createAsset } from "@/lib/actions/assets";
import type {
  Account,
  Environment,
  Expense,
  ExpenseCategory,
  OrganizationMember,
  Property,
} from "@/lib/types";

const PAYMENT_METHOD_LABEL: Record<string, string> = {
  caja: "Caja",
  banco: "Banco",
  transferencia: "Transferencia",
  qr: "QR",
  tarjeta: "Tarjeta",
};

export function ExpensesClient({
  expenses,
  properties,
  environments,
  accounts,
  categories,
  members,
  attachmentCounts,
  convertedExpenseIds,
  currency,
  canWrite,
  defaultExpenseType = "operativo",
}: {
  expenses: Expense[];
  properties: Property[];
  environments: Environment[];
  accounts: Account[];
  categories: ExpenseCategory[];
  members: OrganizationMember[];
  attachmentCounts: Record<string, number>;
  convertedExpenseIds: string[];
  currency: string;
  canWrite: boolean;
  defaultExpenseType?: "operativo" | "inversion";
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [converting, setConverting] = useState<Expense | null>(null);
  const [propertyFilter, setPropertyFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [from, setFrom] = useState(startOfMonthISO());
  const [to, setTo] = useState(endOfMonthISO());
  const [categoryList, setCategoryList] = useState(categories);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const convertedSet = useMemo(() => new Set(convertedExpenseIds), [convertedExpenseIds]);

  const filtered = useMemo(
    () =>
      expenses.filter(
        (e) =>
          (!propertyFilter || e.property_id === propertyFilter) &&
          (!categoryFilter || e.category_id === categoryFilter) &&
          (!typeFilter || e.expense_type === typeFilter) &&
          (!from || e.date >= from) &&
          (!to || e.date <= to)
      ),
    [expenses, propertyFilter, categoryFilter, typeFilter, from, to]
  );

  const dailyTotals = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const e of filtered) byDate.set(e.date, (byDate.get(e.date) ?? 0) + Number(e.amount));
    return Array.from(byDate.entries())
      .map(([date, total]) => ({ date, total }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [filtered]);

  const operativeTotal = useMemo(
    () => expenses.filter((e) => e.expense_type === "operativo").reduce((s, e) => s + Number(e.amount), 0),
    [expenses]
  );
  const investmentTotal = useMemo(
    () => expenses.filter((e) => e.expense_type === "inversion").reduce((s, e) => s + Number(e.amount), 0),
    [expenses]
  );

  const total = useMemo(() => filtered.reduce((s, e) => s + Number(e.amount), 0), [filtered]);

  function runAction(fn: () => Promise<{ error: string | null }>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await fn();
        if (result.error) {
          setError(result.error);
          return;
        }
        onDone?.();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Ocurrió un error.");
      }
    });
  }

  function categoryName(id: string | null) {
    return categoryList.find((c) => c.id === id)?.name ?? "Sin categoría";
  }

  // Reopens the newly-created expense in edit mode so attachments can be
  // added right away — AttachmentUploader needs a real entity id, which
  // doesn't exist until the record is saved.
  function handleCreateSubmit(fd: FormData) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await createExpense(fd);
        if (result.error) {
          setError(result.error);
          return;
        }
        setCreating(false);
        if (result.data) setEditing(result.data);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Ocurrió un error.");
      }
    });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {canWrite && (
          <button className="btn-primary" onClick={() => setCreating(true)}>
            + Nuevo gasto
          </button>
        )}
        <select className="input !w-auto" value={propertyFilter} onChange={(e) => setPropertyFilter(e.target.value)}>
          <option value="">Todas las propiedades</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select className="input !w-auto" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">Todas las categorías</option>
          {categoryList.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="input !w-auto" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">Operativo e inversión</option>
          <option value="operativo">Solo operativo</option>
          <option value="inversion">Solo inversión</option>
        </select>
        <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5">
          <label className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
            Desde
            <input
              className="rounded border-none bg-transparent p-0 text-sm text-[var(--color-ink)] outline-none"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <span className="text-[var(--color-muted)]">—</span>
          <label className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
            Hasta
            <input
              className="rounded border-none bg-transparent p-0 text-sm text-[var(--color-ink)] outline-none"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => {
              setFrom(todayISO());
              setTo(todayISO());
            }}
          >
            Hoy
          </button>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => {
              setFrom(startOfMonthISO());
              setTo(endOfMonthISO());
            }}
          >
            Este mes
          </button>
        </div>
        <span className="ml-auto text-right text-sm text-[var(--color-muted)]">
          <span className="block">
            Total filtrado: <span className="font-semibold text-[var(--color-expense)]">{formatCurrency(total, currency)}</span>
          </span>
          <span className="block text-xs">
            Operativo: {formatCurrency(operativeTotal, currency)} · Inversión: {formatCurrency(investmentTotal, currency)}
          </span>
        </span>
      </div>

      {error && <p className="mb-3 text-sm text-[var(--color-danger)]">{error}</p>}

      {filtered.length === 0 ? (
        <EmptyState title="Sin gastos" description="Registra tu primer gasto." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Propiedad</th>
                <th>Categoría</th>
                <th>Descripción</th>
                <th>Tipo</th>
                <th>Método</th>
                <th>Monto</th>
                <th>Adjuntos</th>
                <th>Activo fijo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id}>
                  <td>{formatDate(e.date)}</td>
                  <td>{properties.find((p) => p.id === e.property_id)?.name ?? "—"}</td>
                  <td>{categoryName(e.category_id)}</td>
                  <td className="max-w-[220px] truncate">{e.description}</td>
                  <td>
                    <span
                      className={`badge ${
                        e.expense_type === "inversion"
                          ? "bg-[var(--color-investment)]/15 text-[var(--color-investment)]"
                          : "bg-[var(--color-muted)]/15 text-[var(--color-muted)]"
                      }`}
                    >
                      {e.expense_type === "inversion" ? "Inversión" : "Operativo"}
                    </span>
                  </td>
                  <td>{PAYMENT_METHOD_LABEL[e.payment_method]}</td>
                  <td className="text-[var(--color-expense)]">{formatCurrency(e.amount, currency)}</td>
                  <td>
                    {attachmentCounts[e.id] ? (
                      <button
                        className="badge bg-[var(--color-accent)]/15 text-[var(--color-accent)]"
                        onClick={() => setEditing(e)}
                        title="Ver adjuntos"
                      >
                        {attachmentCounts[e.id]} adjunto{attachmentCounts[e.id] > 1 ? "s" : ""}
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--color-muted)]">—</span>
                    )}
                  </td>
                  <td>
                    {convertedSet.has(e.id) ? (
                      <span className="text-xs text-[var(--color-success)]" title="Ya está en Activos fijos">
                        ✓ En Activos
                      </span>
                    ) : (
                      canWrite && (
                        <button className="btn-secondary !px-2 text-xs" onClick={() => setConverting(e)}>
                          + Activo fijo
                        </button>
                      )
                    )}
                  </td>
                  <td>
                    {canWrite && (
                      <button className="btn-ghost !px-2 text-xs" onClick={() => setEditing(e)}>
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dailyTotals.length > 0 && (
        <div className="card mt-4 overflow-x-auto p-4">
          <h3 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">Total por día</h3>
          <table className="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Total del día</th>
              </tr>
            </thead>
            <tbody>
              {dailyTotals.map((d) => (
                <tr key={d.date}>
                  <td>{formatDate(d.date)}</td>
                  <td className="text-[var(--color-expense)]">{formatCurrency(d.total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <ExpenseForm
          title="Nuevo gasto"
          properties={properties}
          environments={environments}
          accounts={accounts}
          categories={categoryList}
          members={members}
          defaultExpenseType={defaultExpenseType}
          onAddCategory={async (name) => {
            const cat = await createExpenseCategory(name);
            if (cat) setCategoryList((prev) => [...prev, cat as ExpenseCategory]);
            return cat as ExpenseCategory;
          }}
          onClose={() => setCreating(false)}
          onSubmit={handleCreateSubmit}
          pending={pending}
        />
      )}

      {editing && (
        <ExpenseForm
          title="Editar gasto"
          properties={properties}
          environments={environments}
          accounts={accounts}
          categories={categoryList}
          members={members}
          expense={editing}
          onAddCategory={async (name) => {
            const cat = await createExpenseCategory(name);
            if (cat) setCategoryList((prev) => [...prev, cat as ExpenseCategory]);
            return cat as ExpenseCategory;
          }}
          onClose={() => setEditing(null)}
          onSubmit={(fd) => runAction(() => updateExpense(editing.id, fd), () => setEditing(null))}
          onDelete={canWrite ? () => runAction(() => deleteExpense(editing.id), () => setEditing(null)) : undefined}
          pending={pending}
        />
      )}

      {converting && (
        <AssetForm
          title="Agregar a Activos fijos"
          properties={properties}
          environments={environments}
          prefill={{
            property_id: converting.property_id,
            environment_id: converting.environment_id,
            detail: converting.description ?? categoryName(converting.category_id),
            acquired_date: converting.date,
            cost: converting.amount,
            source_expense_id: converting.id,
          }}
          onClose={() => setConverting(null)}
          onSubmit={(fd) => runAction(() => createAsset(fd), () => setConverting(null))}
          pending={pending}
        />
      )}
    </div>
  );
}

function ExpenseForm({
  title,
  properties,
  environments,
  accounts,
  categories,
  members,
  expense,
  defaultExpenseType = "operativo",
  onAddCategory,
  onClose,
  onSubmit,
  onDelete,
  pending,
}: {
  title: string;
  properties: Property[];
  environments: Environment[];
  accounts: Account[];
  categories: ExpenseCategory[];
  members: OrganizationMember[];
  expense?: Expense;
  defaultExpenseType?: "operativo" | "inversion";
  onAddCategory: (name: string) => Promise<ExpenseCategory>;
  onClose: () => void;
  onSubmit: (fd: FormData) => void;
  onDelete?: () => void;
  pending: boolean;
}) {
  const [propertyId, setPropertyId] = useState(expense?.property_id ?? properties[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState(expense?.category_id ?? "");
  const [attachments, setAttachments] = useAttachments("expense", expense?.id);
  // Capital accounts are resguardadas — Gastos never spends from them.
  const spendableAccounts = accounts.filter((a) => !a.is_capital);
  const envsForProperty = environments.filter((e) => e.property_id === propertyId);

  async function handleNewCategory() {
    const name = window.prompt("Nombre de la nueva categoría");
    if (!name) return;
    const cat = await onAddCategory(name);
    if (cat) setCategoryId(cat.id);
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(new FormData(e.currentTarget));
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Fecha</label>
            <input
              className="input"
              type="date"
              name="date"
              required
              defaultValue={expense?.date ?? new Date().toISOString().slice(0, 10)}
            />
          </div>
          <div>
            <label className="label">Monto</label>
            <input className="input" type="number" step="0.01" name="amount" required defaultValue={expense?.amount} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Propiedad</label>
            <select
              className="input"
              name="property_id"
              required
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Ambiente (opcional)</label>
            <select className="input" name="environment_id" defaultValue={expense?.environment_id ?? ""}>
              <option value="">—</option>
              {envsForProperty.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Categoría</label>
          <div className="flex gap-2">
            <select
              className="input"
              name="category_id"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn-secondary text-xs" onClick={handleNewCategory}>
              + Categoría
            </button>
          </div>
        </div>

        <div>
          <label className="label">Descripción</label>
          <input className="input" name="description" defaultValue={expense?.description ?? ""} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Quién pagó</label>
            <select className="input" name="paid_by" defaultValue={expense?.paid_by ?? ""}>
              <option value="">—</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.profile?.full_name || m.profile?.email || "Miembro"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">A quién se pagó</label>
            <input className="input" name="paid_to" defaultValue={expense?.paid_to ?? ""} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Tipo de gasto</label>
            <select className="input" name="expense_type" defaultValue={expense?.expense_type ?? defaultExpenseType}>
              <option value="operativo">Operativo (día a día)</option>
              <option value="inversion">Inversión / mejora</option>
            </select>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              &ldquo;Inversión&rdquo; no resta de la utilidad operativa que se reparte — úsalo para herramientas,
              reparaciones grandes o mejoras, no para el consumo diario.
            </p>
          </div>
          <div>
            <label className="label">Método de pago</label>
            <select className="input" name="payment_method" defaultValue={expense?.payment_method ?? "caja"}>
              {Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Cuenta (afecta saldo)</label>
          <select
            className="input"
            name="account_id"
            defaultValue={
              expense?.account_id ?? (spendableAccounts.length === 1 ? spendableAccounts[0].id : "")
            }
          >
            <option value="">— (no descuenta de ninguna cuenta)</option>
            {spendableAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Si dejas esto en “—”, el gasto no se restará del saldo de Caja y bancos.
          </p>
        </div>

        <div>
          <label className="label">Notas</label>
          <textarea className="input" name="notes" rows={2} defaultValue={expense?.notes ?? ""} />
        </div>

        {expense && (
          <AttachmentUploader
            organizationId={expense.organization_id}
            entityType="expense"
            entityId={expense.id}
            attachments={attachments}
            onChange={setAttachments}
          />
        )}

        <div className="flex gap-2 pt-1">
          <button className="btn-primary flex-1" disabled={pending}>
            Guardar
          </button>
          {onDelete && (
            <button type="button" className="btn-secondary text-[var(--color-danger)]" onClick={onDelete} disabled={pending}>
              Eliminar
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
