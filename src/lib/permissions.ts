import type { MemberRole } from "@/lib/types";

// Paths each role may open. "all" = unrestricted (current behavior for
// socio/contador/invitado). The first entry of a restricted list is that
// role's default landing page.
const ROLE_PATHS: Record<MemberRole, string[] | "all"> = {
  socio: "all",
  contador: "all",
  invitado: "all",
  admin: ["/dashboard", "/tasks", "/reservations", "/operacion", "/inventory", "/needs", "/reports"],
  supervisor: ["/tasks", "/reservations", "/needs"],
};

export function allowedPaths(role: MemberRole | null): string[] | "all" {
  if (!role) return [];
  return ROLE_PATHS[role];
}

export function defaultPathFor(role: MemberRole | null): string {
  const paths = allowedPaths(role);
  if (paths === "all") return "/dashboard";
  return paths[0] ?? "/dashboard";
}

export function canAccessPath(role: MemberRole | null, pathname: string): boolean {
  const paths = allowedPaths(role);
  if (paths === "all") return true;
  return paths.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
