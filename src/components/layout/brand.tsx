import { cn } from "@/lib/utils";

export function Brand({ name, logoUrl, className }: { name: string; logoUrl?: string | null; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5 min-w-0", className)}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="h-8 w-8 rounded-lg object-contain" />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 17l5-6 4 3 7-8" />
          </svg>
        </span>
      )}
      <span className="truncate text-[15px] font-semibold tracking-tight">{name}</span>
    </div>
  );
}
