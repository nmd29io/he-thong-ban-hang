import type { AuditEvent } from "./types";

function orderNumber(snapshot: unknown) {
  if (snapshot && typeof snapshot === "object" && "order_number" in snapshot
    && typeof snapshot.order_number === "string") return snapshot.order_number;
}

export function matchesAudit(event: AuditEvent, search: string) {
  const term = search.trim().toLowerCase();
  return !term || [
    event.actor_email, event.reason, event.action, event.entity_id, event.reference_id,
    orderNumber(event.state_before), orderNumber(event.state_after), orderNumber(event.metadata),
  ].some(value => value?.toLowerCase().includes(term));
}
