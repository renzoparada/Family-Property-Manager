"use client";

import { useState, useTransition } from "react";
import { Modal } from "@/components/ui/modal";
import { formatDate, formatLastSeen } from "@/lib/format";
import { inviteMember, updateMemberRole, removeMember, setMemberProperties } from "@/lib/actions/members";
import type { MemberProperty, MemberRole, OrganizationMember, Property } from "@/lib/types";

const ROLE_LABEL: Record<MemberRole, string> = {
  admin: "Administrador",
  socio: "Socio",
  contador: "Contador",
  invitado: "Invitado (solo lectura)",
  supervisor: "Supervisor",
};

export function MembersClient({
  members,
  properties,
  memberProperties,
  currentUserId,
}: {
  members: OrganizationMember[];
  properties: Property[];
  memberProperties: MemberProperty[];
  currentUserId: string;
}) {
  const [inviting, setInviting] = useState(false);
  const [assigningProperties, setAssigningProperties] = useState<OrganizationMember | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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
      <div className="mb-4">
        <button className="btn-primary" onClick={() => setInviting(true)}>
          + Agregar miembro
        </button>
      </div>

      {error && <p className="mb-3 text-sm text-[var(--color-danger)]">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>WhatsApp</th>
              <th>Rol</th>
              <th>Propiedades (Reportes)</th>
              <th>Desde</th>
              <th>Última actividad</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td>{m.profile?.full_name ?? "—"}</td>
                <td>{m.profile?.email ?? "—"}</td>
                <td>{m.profile?.whatsapp ?? "—"}</td>
                <td>
                  <select
                    className="input py-1"
                    value={m.role}
                    disabled={pending}
                    onChange={(e) =>
                      runAction(() => updateMemberRole(m.id, e.target.value as MemberRole))
                    }
                  >
                    {Object.entries(ROLE_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {m.role === "admin" ? (
                    <button className="btn-secondary !px-2 text-xs" onClick={() => setAssigningProperties(m)}>
                      {memberProperties.filter((mp) => mp.member_id === m.id).length} asignada
                      {memberProperties.filter((mp) => mp.member_id === m.id).length === 1 ? "" : "s"}
                    </button>
                  ) : (
                    <span className="text-xs text-[var(--color-muted)]">—</span>
                  )}
                </td>
                <td>{formatDate(m.created_at)}</td>
                <td className="text-xs text-[var(--color-muted)]">
                  {formatLastSeen(m.profile?.last_seen_at ?? null)}
                </td>
                <td>
                  {m.user_id !== currentUserId && (
                    <button
                      className="btn-ghost !px-2 text-xs text-[var(--color-danger)]"
                      disabled={pending}
                      onClick={() => runAction(() => removeMember(m.id))}
                    >
                      Quitar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {inviting && (
        <Modal title="Agregar miembro" onClose={() => setInviting(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              runAction(() => inviteMember(fd), () => setInviting(false));
            }}
          >
            <div>
              <label className="label">Correo</label>
              <input className="input" type="email" name="email" required />
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                La persona debe haberse registrado antes en Family Property Manager con este correo.
              </p>
            </div>
            <div>
              <label className="label">Rol</label>
              <select className="input" name="role" defaultValue="socio">
                {Object.entries(ROLE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <button className="btn-primary w-full" disabled={pending}>
              Agregar
            </button>
          </form>
        </Modal>
      )}

      {assigningProperties && (
        <PropertyAssignmentModal
          member={assigningProperties}
          properties={properties}
          assignedPropertyIds={memberProperties
            .filter((mp) => mp.member_id === assigningProperties.id)
            .map((mp) => mp.property_id)}
          onClose={() => setAssigningProperties(null)}
          onSubmit={(propertyIds) =>
            runAction(
              () => setMemberProperties(assigningProperties.id, propertyIds),
              () => setAssigningProperties(null)
            )
          }
          pending={pending}
        />
      )}
    </div>
  );
}

function PropertyAssignmentModal({
  member,
  properties,
  assignedPropertyIds,
  onClose,
  onSubmit,
  pending,
}: {
  member: OrganizationMember;
  properties: Property[];
  assignedPropertyIds: string[];
  onClose: () => void;
  onSubmit: (propertyIds: string[]) => void;
  pending: boolean;
}) {
  const [selected, setSelected] = useState<string[]>(assignedPropertyIds);

  function toggle(propertyId: string) {
    setSelected((prev) =>
      prev.includes(propertyId) ? prev.filter((id) => id !== propertyId) : [...prev, propertyId]
    );
  }

  return (
    <Modal
      title={`Propiedades asignadas — ${member.profile?.full_name || member.profile?.email || "Miembro"}`}
      onClose={onClose}
    >
      <p className="mb-3 text-xs text-[var(--color-muted)]">
        Este rol (Administrador) solo ve Reportes de las propiedades que marques aquí.
      </p>
      {properties.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">Todavía no hay propiedades creadas.</p>
      ) : (
        <div className="space-y-2">
          {properties.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm text-[var(--color-ink)]">
              <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
              {p.name}
            </label>
          ))}
        </div>
      )}
      <button
        className="btn-primary mt-4 w-full"
        disabled={pending}
        onClick={() => onSubmit(selected)}
      >
        Guardar
      </button>
    </Modal>
  );
}
