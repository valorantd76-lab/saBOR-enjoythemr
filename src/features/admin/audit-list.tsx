import { AUDIT_ACTION_LABELS } from "@/lib/labels";
import { formatDateTime } from "@/lib/dates";

export interface AuditItem {
  id: number;
  action: string;
  actor_email: string | null;
  target_label: string | null;
  created_at: string;
}

export function AuditList({ rows }: { rows: AuditItem[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted">Nenhum registro.</p>;
  return (
    <ul className="divide-y divide-border text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
          <p className="min-w-0">
            <span className="font-medium">{AUDIT_ACTION_LABELS[r.action] ?? r.action}</span>
            {r.target_label && <span className="text-muted"> · {r.target_label}</span>}
            <span className="block text-xs text-muted">por {r.actor_email ?? "sistema"}</span>
          </p>
          <time className="text-xs text-muted tabular" dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
        </li>
      ))}
    </ul>
  );
}
