import { formatCents } from "@/lib/money";
import { Progress } from "@/components/ui/misc";

export function CreditCardVisual({ name, brand, lastDigits, color, limit, used }: {
  name: string; brand: string | null; lastDigits: string | null; color: string; limit: number; used: number;
}) {
  const pct = limit > 0 ? (used / limit) * 100 : 0;
  return (
    <div className="space-y-3">
      <div
        className="relative aspect-[1.7/1] w-full overflow-hidden rounded-xl p-4 text-white shadow-lg"
        style={{ background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 55%, #000))` }}
      >
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" aria-hidden />
        <div className="relative flex h-full flex-col justify-between">
          <div className="flex items-start justify-between">
            <p className="font-semibold">{name}</p>
            <p className="text-xs uppercase opacity-80">{brand}</p>
          </div>
          <p className="font-mono text-sm tracking-widest opacity-90">•••• •••• •••• {lastDigits ?? "••••"}</p>
        </div>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>Utilizado <span className="tabular font-medium text-foreground">{formatCents(used)}</span></span>
          <span>Disponível <span className="tabular font-medium text-foreground">{formatCents(limit - used)}</span></span>
        </div>
        <Progress value={pct} label="Limite utilizado" color={pct >= 90 ? "var(--danger)" : pct >= 70 ? "var(--warning)" : "var(--primary)"} />
        <p className="mt-1 text-right text-[11px] text-muted">Limite {formatCents(limit)}</p>
      </div>
    </div>
  );
}
