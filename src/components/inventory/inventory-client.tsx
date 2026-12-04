"use client";

import { useMemo, useState, useTransition } from "react";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrency, formatDate, startOfMonthISO } from "@/lib/format";
import {
  createInventoryCategory,
  createInventoryItem,
  updateInventoryItem,
  setInventoryItemActive,
  deleteInventoryItem,
  createInventoryMovement,
  deleteInventoryMovement,
} from "@/lib/actions/inventory";
import type {
  Account,
  InventoryCategory,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  OrganizationMember,
  Property,
} from "@/lib/types";

const MOVEMENT_LABEL: Record<InventoryMovementType, string> = {
  entrada: "Entrada",
  venta: "Venta",
  uso_interno: "Uso interno (adm/comercial)",
  vencimiento: "Vencimiento",
};

// "unidad" es el valor por defecto cuando no se especifica una unidad real
// (kg, litro, caja...) — no vale la pena mostrarlo junto a cada cantidad.
function formatQty(qty: number, unit: string) {
  return unit.trim().toLowerCase() === "unidad" ? `${qty}` : `${qty} ${unit}`;
}

function signedQty(m: InventoryMovement) {
  return m.movement_type === "entrada" ? Number(m.quantity) : -Number(m.quantity);
}

function daysAgoISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function InventoryClient({
  items,
  movements,
  categories,
  properties,
  members,
  accounts,
  currency,
  canWrite,
}: {
  items: InventoryItem[];
  movements: InventoryMovement[];
  categories: InventoryCategory[];
  properties: Property[];
  members: OrganizationMember[];
  accounts: Account[];
  currency: string;
  canWrite: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [viewing, setViewing] = useState<InventoryItem | null>(null);
  const [addingMovement, setAddingMovement] = useState<InventoryItem | null>(null);
  const [propertyFilter, setPropertyFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"activos" | "baja" | "todos">("activos");
  const [rotationRange, setRotationRange] = useState<"30d" | "mes" | "todo">("30d");
  const [categoryList, setCategoryList] = useState(categories);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const stockByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of movements) {
      map.set(m.item_id, (map.get(m.item_id) ?? 0) + signedQty(m));
    }
    return map;
  }, [movements]);

  const rotationSince = useMemo(() => {
    if (rotationRange === "30d") return daysAgoISO(30);
    if (rotationRange === "mes") return startOfMonthISO();
    return "0000-01-01";
  }, [rotationRange]);

  // "Rotación" is about sales velocity specifically — uso_interno and
  // vencimiento are losses, not turnover, so they're tracked separately
  // below instead of counting toward which products "rotan más".
  const ventasByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of movements) {
      if (m.movement_type !== "venta" || m.date < rotationSince) continue;
      map.set(m.item_id, (map.get(m.item_id) ?? 0) + Number(m.quantity));
    }
    return map;
  }, [movements, rotationSince]);

  const periodTotals = useMemo(() => {
    const totals: Record<InventoryMovementType, number> = { entrada: 0, venta: 0, uso_interno: 0, vencimiento: 0 };
    for (const m of movements) {
      if (m.date < rotationSince) continue;
      totals[m.movement_type] += Number(m.quantity);
    }
    return totals;
  }, [movements, rotationSince]);

  function categoryName(id: string | null) {
    return categoryList.find((c) => c.id === id)?.name ?? "Sin categoría";
  }

  function propertyName(id: string) {
    return properties.find((p) => p.id === id)?.name ?? "—";
  }

  function memberName(userId: string | null) {
    if (!userId) return "—";
    const m = members.find((mem) => mem.user_id === userId);
    return m?.profile?.full_name ?? m?.profile?.email ?? "—";
  }

  const filtered = useMemo(
    () =>
      items.filter(
        (i) =>
          (!propertyFilter || i.property_id === propertyFilter) &&
          (!categoryFilter || i.category_id === categoryFilter) &&
          (statusFilter === "todos" || (statusFilter === "activos" ? i.is_active : !i.is_active))
      ),
    [items, propertyFilter, categoryFilter, statusFilter]
  );

  const activeItems = useMemo(() => items.filter((i) => i.is_active), [items]);

  const stockValue = useMemo(
    () =>
      activeItems.reduce((s, i) => s + (i.cost_price ? (stockByItem.get(i.id) ?? 0) * i.cost_price : 0), 0),
    [activeItems, stockByItem]
  );

  const lowStockCount = useMemo(
    () =>
      activeItems.filter((i) => i.min_stock != null && (stockByItem.get(i.id) ?? 0) <= i.min_stock).length,
    [activeItems, stockByItem]
  );

  const topRotating = useMemo(
    () =>
      [...activeItems]
        .map((i) => ({ item: i, qty: ventasByItem.get(i.id) ?? 0 }))
        .filter((r) => r.qty > 0)
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 5),
    [activeItems, ventasByItem]
  );

  const leastRotating = useMemo(
    () =>
      [...activeItems]
        .map((i) => ({ item: i, qty: ventasByItem.get(i.id) ?? 0 }))
        .sort((a, b) => a.qty - b.qty)
        .slice(0, 5),
    [activeItems, ventasByItem]
  );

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

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-3">
          <div className="text-xs text-[var(--color-muted)]">Productos activos</div>
          <div className="text-xl font-semibold text-[var(--color-ink)]">{activeItems.length}</div>
        </div>
        <div className="card p-3">
          <div className="text-xs text-[var(--color-muted)]">Valor de stock estimado</div>
          <div className="text-xl font-semibold text-[var(--color-ink)]">{formatCurrency(stockValue, currency)}</div>
        </div>
        <div className="card p-3">
          <div className="text-xs text-[var(--color-muted)]">Bajo stock mínimo</div>
          <div className={`text-xl font-semibold ${lowStockCount > 0 ? "text-[var(--color-danger)]" : "text-[var(--color-ink)]"}`}>
            {lowStockCount}
          </div>
        </div>
      </div>

      <div className="my-4 flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold text-[var(--color-ink)]">Rotación</h3>
        <select className="input !w-auto" value={rotationRange} onChange={(e) => setRotationRange(e.target.value as typeof rotationRange)}>
          <option value="30d">Últimos 30 días</option>
          <option value="mes">Este mes</option>
          <option value="todo">Todo el histórico</option>
        </select>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <div className="card overflow-x-auto p-4">
          <h4 className="mb-2 text-xs font-semibold text-[var(--color-muted)]">Más rotación (ventas)</h4>
          {topRotating.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">Sin ventas en el periodo.</p>
          ) : (
            <table className="data-table">
              <tbody>
                {topRotating.map((r) => (
                  <tr key={r.item.id}>
                    <td>{r.item.name}</td>
                    <td className="text-right">{formatQty(r.qty, r.item.unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card overflow-x-auto p-4">
          <h4 className="mb-2 text-xs font-semibold text-[var(--color-muted)]">Menos rotación</h4>
          <table className="data-table">
            <tbody>
              {leastRotating.map((r) => (
                <tr key={r.item.id}>
                  <td>{r.item.name}</td>
                  <td className="text-right">{formatQty(r.qty, r.item.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="card p-3 text-center">
          <div className="text-xs text-[var(--color-muted)]">Entradas</div>
          <div className="font-semibold text-[var(--color-income)]">{periodTotals.entrada}</div>
        </div>
        <div className="card p-3 text-center">
          <div className="text-xs text-[var(--color-muted)]">Vendido</div>
          <div className="font-semibold text-[var(--color-ink)]">{periodTotals.venta}</div>
        </div>
        <div className="card p-3 text-center">
          <div className="text-xs text-[var(--color-muted)]">Uso interno</div>
          <div className="font-semibold text-[var(--color-warning)]">{periodTotals.uso_interno}</div>
        </div>
        <div className="card p-3 text-center">
          <div className="text-xs text-[var(--color-muted)]">Vencido</div>
          <div className="font-semibold text-[var(--color-danger)]">{periodTotals.vencimiento}</div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        {canWrite && (
          <button className="btn-primary" onClick={() => setCreating(true)}>
            + Nuevo producto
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
        <select className="input !w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
          <option value="activos">Activos</option>
          <option value="baja">Dados de baja</option>
          <option value="todos">Todos</option>
        </select>
      </div>

      {error && <p className="mb-3 text-sm text-[var(--color-danger)]">{error}</p>}

      {filtered.length === 0 ? (
        <EmptyState title="Sin productos" description="Registra tu primer insumo de alimentos o bebidas." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Propiedad</th>
                <th>Stock</th>
                <th>Costo</th>
                <th>Estado</th>
                <th>Fecha de compra</th>
                <th>Fecha baja</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => {
                const stock = stockByItem.get(i.id) ?? 0;
                const low = i.min_stock != null && stock <= i.min_stock;
                return (
                  <tr key={i.id}>
                    <td>{i.name}</td>
                    <td>{categoryName(i.category_id)}</td>
                    <td>{propertyName(i.property_id)}</td>
                    <td className={low ? "font-medium text-[var(--color-danger)]" : ""}>
                      {formatQty(stock, i.unit)}
                    </td>
                    <td>{i.cost_price != null ? formatCurrency(i.cost_price, currency) : "—"}</td>
                    <td>
                      <span className={`badge ${i.is_active ? "bg-[var(--color-success)]/15 text-[var(--color-success)]" : "bg-[var(--color-muted)]/15 text-[var(--color-muted)]"}`}>
                        {i.is_active ? "Activo" : "Dado de baja"}
                      </span>
                    </td>
                    <td>{formatDate(i.purchased_at)}</td>
                    <td>{i.discontinued_at ? formatDate(i.discontinued_at) : "—"}</td>
                    <td className="whitespace-nowrap">
                      <button className="btn-ghost !px-2 text-xs" onClick={() => setViewing(i)}>
                        Movimientos
                      </button>
                      {canWrite && (
                        <button className="btn-ghost !px-2 text-xs" onClick={() => setEditing(i)}>
                          Editar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <ItemForm
          title="Nuevo producto"
          properties={properties}
          categories={categoryList}
          onAddCategory={async (name) => {
            const cat = await createInventoryCategory(name);
            if (cat) setCategoryList((prev) => [...prev, cat as InventoryCategory]);
            return cat as InventoryCategory;
          }}
          onClose={() => setCreating(false)}
          onSubmit={(fd) => runAction(() => createInventoryItem(fd), () => setCreating(false))}
          pending={pending}
        />
      )}

      {editing && (
        <ItemForm
          title="Editar producto"
          properties={properties}
          categories={categoryList}
          item={editing}
          onAddCategory={async (name) => {
            const cat = await createInventoryCategory(name);
            if (cat) setCategoryList((prev) => [...prev, cat as InventoryCategory]);
            return cat as InventoryCategory;
          }}
          onClose={() => setEditing(null)}
          onSubmit={(fd) => runAction(() => updateInventoryItem(editing.id, fd), () => setEditing(null))}
          onToggleActive={() =>
            runAction(() => setInventoryItemActive(editing.id, !editing.is_active), () => setEditing(null))
          }
          onDelete={() => runAction(() => deleteInventoryItem(editing.id), () => setEditing(null))}
          pending={pending}
        />
      )}

      {viewing && (
        <Modal title={`Movimientos — ${viewing.name}`} onClose={() => setViewing(null)}>
          <div className="mb-3 flex items-center justify-between text-sm">
            <span>
              Stock actual:{" "}
              <span className="font-semibold">{formatQty(stockByItem.get(viewing.id) ?? 0, viewing.unit)}</span>
            </span>
            {canWrite && (
              <button className="btn-secondary text-xs" onClick={() => setAddingMovement(viewing)}>
                + Movimiento
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Cantidad</th>
                  <th>Costo unit.</th>
                  <th>Registró</th>
                  <th>Autorizó</th>
                  <th>Notas</th>
                  {canWrite && <th></th>}
                </tr>
              </thead>
              <tbody>
                {movements
                  .filter((m) => m.item_id === viewing.id)
                  .map((m) => (
                    <tr key={m.id}>
                      <td>{formatDate(m.date)}</td>
                      <td>
                        <span
                          className={
                            m.movement_type === "entrada"
                              ? "text-[var(--color-income)]"
                              : m.movement_type === "venta"
                                ? "text-[var(--color-ink)]"
                                : m.movement_type === "uso_interno"
                                  ? "text-[var(--color-warning)]"
                                  : "text-[var(--color-danger)]"
                          }
                        >
                          {MOVEMENT_LABEL[m.movement_type]}
                        </span>
                      </td>
                      <td>
                        {m.movement_type === "entrada" ? "+" : "-"}
                        {formatQty(m.quantity, viewing.unit)}
                      </td>
                      <td>{m.unit_cost != null ? formatCurrency(m.unit_cost, currency) : "—"}</td>
                      <td>{memberName(m.created_by)}</td>
                      <td>{memberName(m.authorized_by)}</td>
                      <td className="max-w-[160px] truncate">{m.notes}</td>
                      {canWrite && (
                        <td>
                          <button
                            className="text-xs text-[var(--color-danger)]"
                            onClick={() => runAction(() => deleteInventoryMovement(m.id))}
                          >
                            Quitar
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                {movements.filter((m) => m.item_id === viewing.id).length === 0 && (
                  <tr>
                    <td colSpan={canWrite ? 8 : 7} className="text-center text-[var(--color-muted)]">
                      Sin movimientos aún.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {addingMovement && (
        <MovementForm
          item={addingMovement}
          members={members}
          accounts={accounts}
          pending={pending}
          onClose={() => setAddingMovement(null)}
          onSubmit={(fd) =>
            runAction(
              () => createInventoryMovement(addingMovement.id, fd),
              () => setAddingMovement(null)
            )
          }
        />
      )}
    </div>
  );
}

function MovementForm({
  item,
  members,
  accounts,
  pending,
  onClose,
  onSubmit,
}: {
  item: InventoryItem;
  members: OrganizationMember[];
  accounts: Account[];
  pending: boolean;
  onClose: () => void;
  onSubmit: (fd: FormData) => void;
}) {
  const [movementType, setMovementType] = useState<InventoryMovementType>("entrada");
  const isBaja = movementType === "uso_interno" || movementType === "vencimiento";
  const isVenta = movementType === "venta";
  const isEntrada = movementType === "entrada";
  const spendableAccounts = accounts.filter((a) => !a.is_capital);

  return (
    <Modal title={`Nuevo movimiento — ${item.name}`} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(new FormData(e.currentTarget));
        }}
      >
        <input type="hidden" name="property_id" value={item.property_id} />
        <input type="hidden" name="item_name" value={item.name} />
        <div>
          <label className="label">Tipo</label>
          <select
            className="input"
            name="movement_type"
            required
            value={movementType}
            onChange={(e) => setMovementType(e.target.value as InventoryMovementType)}
          >
            <option value="entrada">Entrada (compra / reposición)</option>
            <option value="venta">Venta</option>
            <option value="uso_interno">Uso interno (administrativo / comercial)</option>
            <option value="vencimiento">Vencimiento</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Fecha</label>
            <input className="input" name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
          </div>
          <div>
            <label className="label">
              Cantidad{item.unit.trim().toLowerCase() !== "unidad" ? ` (${item.unit})` : ""}
            </label>
            <input className="input" name="quantity" type="number" step="0.01" required />
          </div>
        </div>
        <div>
          <label className="label">{isVenta ? "Precio de venta unitario" : "Costo unitario (opcional, solo entradas)"}</label>
          <input
            className="input"
            name="unit_cost"
            type="number"
            step="0.01"
            required={isVenta}
            defaultValue={isVenta ? item.sale_price ?? "" : item.cost_price ?? ""}
          />
        </div>
        {isVenta && (
          <div>
            <label className="label">Cuenta donde entra el dinero</label>
            <select className="input" name="account_id" required={isVenta} defaultValue="">
              <option value="">Selecciona una cuenta</option>
              {spendableAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Esta venta también se registra como Ingreso en Operación, acreditado a esta cuenta.
            </p>
          </div>
        )}
        {isEntrada && (
          <div>
            <label className="label">Cuenta de pago (opcional)</label>
            <select className="input" name="account_id" defaultValue="">
              <option value="">— (solo ajustar stock, sin registrar gasto)</option>
              {spendableAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Si eliges una cuenta, esta compra también se registra como Gasto en Operación (con el costo
              unitario de arriba), descontado de esa cuenta.
            </p>
          </div>
        )}
        {isBaja && (
          <div>
            <label className="label">Autorizado por</label>
            <select className="input" name="authorized_by" required={isBaja} defaultValue="">
              <option value="">Selecciona quién autoriza esta baja</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.profile?.full_name || m.profile?.email || "Miembro"}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Toda baja por uso interno o vencimiento debe quedar trazada a quien la autorizó.
            </p>
          </div>
        )}
        <div>
          <label className="label">Notas</label>
          <input className="input" name="notes" placeholder="Ej. compra en mercado, merma por vencimiento" />
        </div>
        <button className="btn-primary w-full" disabled={pending}>
          Registrar
        </button>
      </form>
    </Modal>
  );
}

function ItemForm({
  title,
  properties,
  categories,
  item,
  onAddCategory,
  onClose,
  onSubmit,
  onToggleActive,
  onDelete,
  pending,
}: {
  title: string;
  properties: Property[];
  categories: InventoryCategory[];
  item?: InventoryItem;
  onAddCategory: (name: string) => Promise<InventoryCategory>;
  onClose: () => void;
  onSubmit: (fd: FormData) => void;
  onToggleActive?: () => void;
  onDelete?: () => void;
  pending: boolean;
}) {
  const [categoryId, setCategoryId] = useState(item?.category_id ?? "");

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
        <div>
          <label className="label">Nombre</label>
          <input className="input" name="name" required defaultValue={item?.name ?? ""} placeholder="Ej. Coca Cola 2L" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Propiedad</label>
            <select className="input" name="property_id" required defaultValue={item?.property_id ?? properties[0]?.id ?? ""}>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Unidad</label>
            <input className="input" name="unit" defaultValue={item?.unit ?? ""} placeholder="unidad, kg, litro..." />
          </div>
        </div>

        <div>
          <label className="label">Categoría</label>
          <div className="flex gap-2">
            <select className="input" name="category_id" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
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

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Fecha de compra</label>
            <input
              className="input"
              name="purchased_at"
              type="date"
              defaultValue={item?.purchased_at ?? new Date().toISOString().slice(0, 10)}
            />
          </div>
          <div>
            <label className="label">Costo</label>
            <input className="input" name="cost_price" type="number" step="0.01" defaultValue={item?.cost_price ?? ""} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Precio venta (opcional)</label>
            <input className="input" name="sale_price" type="number" step="0.01" defaultValue={item?.sale_price ?? ""} />
          </div>
          <div>
            <label className="label">Stock mínimo (opcional)</label>
            <input className="input" name="min_stock" type="number" step="0.01" defaultValue={item?.min_stock ?? ""} />
          </div>
        </div>

        {!item && (
          <div>
            <label className="label">Cantidad inicial (opcional)</label>
            <input className="input" name="initial_qty" type="number" step="0.01" placeholder="Ej. 6" />
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Si ya compraste varias unidades, ponlas aquí y se registran de una — no hace falta crear el
              producto y luego ir a Movimientos a cargar la entrada por separado.
            </p>
          </div>
        )}

        <div>
          <label className="label">Notas</label>
          <textarea className="input" name="notes" rows={2} defaultValue={item?.notes ?? ""} />
        </div>

        <div className="flex gap-2 pt-1">
          <button className="btn-primary flex-1" disabled={pending}>
            Guardar
          </button>
          {onToggleActive && (
            <button type="button" className="btn-secondary text-xs" onClick={onToggleActive} disabled={pending}>
              {item?.is_active ? "Dar de baja" : "Reactivar"}
            </button>
          )}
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
