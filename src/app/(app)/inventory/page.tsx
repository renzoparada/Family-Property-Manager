import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext, canWrite } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { InventoryClient } from "@/components/inventory/inventory-client";
import type {
  InventoryCategory,
  InventoryItem,
  InventoryMovement,
  Property,
} from "@/lib/types";

export default async function InventoryPage() {
  const session = await getSessionContext();
  if (!session?.activeOrgId) redirect("/login");

  const supabase = await createClient();
  const [{ data: items }, { data: movements }, { data: categories }, { data: properties }, { data: org }] =
    await Promise.all([
      supabase
        .from("inventory_items")
        .select("*")
        .eq("organization_id", session.activeOrgId)
        .order("name"),
      supabase
        .from("inventory_movements")
        .select("*")
        .eq("organization_id", session.activeOrgId)
        .order("date", { ascending: false }),
      supabase
        .from("inventory_categories")
        .select("*")
        .eq("organization_id", session.activeOrgId)
        .order("name"),
      supabase
        .from("properties")
        .select("*")
        .eq("organization_id", session.activeOrgId)
        .eq("is_active", true)
        .order("name"),
      supabase.from("organizations").select("*").eq("id", session.activeOrgId).single(),
    ]);

  return (
    <div>
      <PageHeader
        title="Inventario"
        description="Insumos de alimentos y bebidas — stock, rotación, altas y bajas."
      />
      <InventoryClient
        items={(items ?? []) as InventoryItem[]}
        movements={(movements ?? []) as InventoryMovement[]}
        categories={(categories ?? []) as InventoryCategory[]}
        properties={(properties ?? []) as Property[]}
        currency={org?.currency ?? "BOB"}
        canWrite={canWrite(session.activeRole)}
      />
    </div>
  );
}
