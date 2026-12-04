"use server";

import { revalidatePath } from "next/cache";
import { requireWriteContext, parseAmount, str, safeAction, type ActionResult } from "@/lib/actions/util";
import type { InventoryMovementType } from "@/lib/types";

export async function createInventoryCategory(name: string) {
  const { supabase, orgId } = await requireWriteContext();
  const { data, error } = await supabase
    .from("inventory_categories")
    .insert({ organization_id: orgId, name: name.trim() })
    .select()
    .single();
  if (error) throw new Error(error.message);
  revalidatePath("/inventory");
  return data;
}

export async function createInventoryItem(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const { supabase, orgId, userId } = await requireWriteContext();

    const propertyId = str(formData.get("property_id"));
    const name = str(formData.get("name"));
    if (!propertyId || !name) throw new Error("Completa la propiedad y el nombre.");

    const costRaw = str(formData.get("cost_price"));
    const saleRaw = str(formData.get("sale_price"));
    const minStockRaw = str(formData.get("min_stock"));
    const purchasedAt = str(formData.get("purchased_at")) ?? new Date().toISOString().slice(0, 10);
    const initialQty = Math.abs(parseAmount(formData.get("initial_qty")));

    const { data, error } = await supabase
      .from("inventory_items")
      .insert({
        organization_id: orgId,
        property_id: propertyId,
        category_id: str(formData.get("category_id")),
        name,
        unit: str(formData.get("unit")) ?? "unidad",
        cost_price: costRaw ? Number(costRaw) : null,
        sale_price: saleRaw ? Number(saleRaw) : null,
        min_stock: minStockRaw ? Number(minStockRaw) : null,
        notes: str(formData.get("notes")),
        purchased_at: purchasedAt,
        created_by: userId,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    // Carga el stock inicial (ej. las 6 botellas que recién compraste) en
    // la misma operación, para no tener que crear el producto y luego ir
    // a registrar una "entrada" aparte.
    if (initialQty > 0) {
      const { error: movementError } = await supabase.from("inventory_movements").insert({
        organization_id: orgId,
        item_id: data.id,
        movement_type: "entrada",
        quantity: initialQty,
        unit_cost: costRaw ? Number(costRaw) : null,
        date: purchasedAt,
        notes: "Stock inicial",
        created_by: userId,
      });
      if (movementError) throw new Error(movementError.message);
    }

    revalidatePath("/inventory");
    return { error: null };
  });
}

export async function updateInventoryItem(itemId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const { supabase } = await requireWriteContext();

    const propertyId = str(formData.get("property_id"));
    const name = str(formData.get("name"));
    if (!propertyId || !name) throw new Error("Completa la propiedad y el nombre.");

    const costRaw = str(formData.get("cost_price"));
    const saleRaw = str(formData.get("sale_price"));
    const minStockRaw = str(formData.get("min_stock"));

    const { error } = await supabase
      .from("inventory_items")
      .update({
        property_id: propertyId,
        category_id: str(formData.get("category_id")),
        name,
        unit: str(formData.get("unit")) ?? "unidad",
        cost_price: costRaw ? Number(costRaw) : null,
        sale_price: saleRaw ? Number(saleRaw) : null,
        min_stock: minStockRaw ? Number(minStockRaw) : null,
        notes: str(formData.get("notes")),
        purchased_at: str(formData.get("purchased_at")) ?? new Date().toISOString().slice(0, 10),
      })
      .eq("id", itemId);
    if (error) throw new Error(error.message);

    revalidatePath("/inventory");
    return { error: null };
  });
}

export async function setInventoryItemActive(itemId: string, active: boolean): Promise<ActionResult> {
  return safeAction(async () => {
    const { supabase } = await requireWriteContext();
    const { error } = await supabase
      .from("inventory_items")
      .update({
        is_active: active,
        discontinued_at: active ? null : new Date().toISOString().slice(0, 10),
      })
      .eq("id", itemId);
    if (error) throw new Error(error.message);
    revalidatePath("/inventory");
    return { error: null };
  });
}

export async function deleteInventoryItem(itemId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const { supabase } = await requireWriteContext();
    const { error } = await supabase.from("inventory_items").delete().eq("id", itemId);
    if (error) throw new Error(error.message);
    revalidatePath("/inventory");
    return { error: null };
  });
}

export async function createInventoryMovement(itemId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const { supabase, orgId, userId } = await requireWriteContext();

    const quantity = Math.abs(parseAmount(formData.get("quantity")));
    if (quantity <= 0) throw new Error("La cantidad debe ser mayor a cero.");
    const unitCostRaw = str(formData.get("unit_cost"));
    const movementType = (str(formData.get("movement_type")) ?? "entrada") as InventoryMovementType;
    const authorizedBy = str(formData.get("authorized_by"));
    if ((movementType === "uso_interno" || movementType === "vencimiento") && !authorizedBy) {
      throw new Error("Toda baja (uso interno o vencimiento) debe indicar quién la autoriza.");
    }
    const date = str(formData.get("date")) ?? new Date().toISOString().slice(0, 10);
    const unitCost = unitCostRaw ? Number(unitCostRaw) : null;
    const accountId = str(formData.get("account_id"));

    const itemName = str(formData.get("item_name")) ?? "producto";
    const propertyId = str(formData.get("property_id"));

    // Una Venta no solo descuenta stock — también genera el Ingreso (y su
    // transacción) en Operación, para no tener que cargarlo dos veces.
    let incomeId: string | null = null;
    if (movementType === "venta") {
      if (!accountId) throw new Error("Selecciona la cuenta donde entra el dinero de la venta.");
      if (!unitCost || unitCost <= 0) throw new Error("Ingresa el precio de venta unitario.");
      if (!propertyId) throw new Error("No se encontró la propiedad del producto.");
      const amount = quantity * unitCost;

      const { data: income, error: incomeError } = await supabase
        .from("incomes")
        .insert({
          organization_id: orgId,
          property_id: propertyId,
          date,
          amount,
          description: `Venta: ${itemName} x${quantity}`,
          received_by: userId,
          account_id: accountId,
          created_by: userId,
        })
        .select()
        .single();
      if (incomeError) throw new Error(incomeError.message);
      incomeId = income.id;

      const { error: txError } = await supabase.from("transactions").insert({
        organization_id: orgId,
        account_id: accountId,
        date,
        amount,
        description: income.description,
        source_type: "income",
        source_id: income.id,
        created_by: userId,
      });
      if (txError) throw new Error(txError.message);
    }

    // Una Entrada (compra) puede además generar su Gasto, pero es
    // opcional: elegir una cuenta de pago es lo que activa esto — sin
    // cuenta, solo queda el ajuste de stock (ej. conteo físico).
    let expenseId: string | null = null;
    if (movementType === "entrada" && accountId) {
      if (!unitCost || unitCost <= 0) throw new Error("Ingresa el costo unitario para registrar el gasto.");
      if (!propertyId) throw new Error("No se encontró la propiedad del producto.");
      const amount = quantity * unitCost;

      const { data: expense, error: expenseError } = await supabase
        .from("expenses")
        .insert({
          organization_id: orgId,
          property_id: propertyId,
          date,
          amount,
          description: `Compra: ${itemName} x${quantity}`,
          paid_by: userId,
          account_id: accountId,
          expense_type: "operativo",
          created_by: userId,
        })
        .select()
        .single();
      if (expenseError) throw new Error(expenseError.message);
      expenseId = expense.id;

      const { error: txError } = await supabase.from("transactions").insert({
        organization_id: orgId,
        account_id: accountId,
        date,
        amount: -amount,
        description: expense.description,
        source_type: "expense",
        source_id: expense.id,
        created_by: userId,
      });
      if (txError) throw new Error(txError.message);
    }

    const { error } = await supabase.from("inventory_movements").insert({
      organization_id: orgId,
      item_id: itemId,
      movement_type: movementType,
      quantity,
      unit_cost: unitCost,
      date,
      notes: str(formData.get("notes")),
      authorized_by: authorizedBy,
      account_id: movementType === "venta" || movementType === "entrada" ? accountId : null,
      income_id: incomeId,
      expense_id: expenseId,
      created_by: userId,
    });
    if (error) throw new Error(error.message);

    revalidatePath("/inventory");
    if (incomeId || expenseId) {
      revalidatePath("/operacion");
      revalidatePath("/inversion");
      revalidatePath("/dashboard");
      revalidatePath("/accounts");
    }
    return { error: null };
  });
}

export async function deleteInventoryMovement(movementId: string): Promise<ActionResult> {
  return safeAction(async () => {
    const { supabase } = await requireWriteContext();

    const { data: movement } = await supabase
      .from("inventory_movements")
      .select("income_id, expense_id")
      .eq("id", movementId)
      .single();

    if (movement?.income_id) {
      await supabase.from("transactions").delete().eq("source_type", "income").eq("source_id", movement.income_id);
      await supabase.from("incomes").delete().eq("id", movement.income_id);
    }
    if (movement?.expense_id) {
      await supabase.from("transactions").delete().eq("source_type", "expense").eq("source_id", movement.expense_id);
      await supabase.from("expenses").delete().eq("id", movement.expense_id);
    }

    const { error } = await supabase.from("inventory_movements").delete().eq("id", movementId);
    if (error) throw new Error(error.message);
    revalidatePath("/inventory");
    if (movement?.income_id || movement?.expense_id) {
      revalidatePath("/operacion");
      revalidatePath("/inversion");
      revalidatePath("/dashboard");
      revalidatePath("/accounts");
    }
    return { error: null };
  });
}
