import { Brand } from "@/components/layout/brand";
import { getPlatformSettings } from "@/server/queries/platform";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const s = await getPlatformSettings();
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-60 dark:opacity-40"
        style={{
          background:
            "radial-gradient(600px circle at 15% 10%, color-mix(in oklab, var(--primary) 18%, transparent), transparent 60%), radial-gradient(500px circle at 90% 90%, color-mix(in oklab, var(--primary) 12%, transparent), transparent 60%)",
        }}
      />
      <div className="w-full max-w-sm animate-slide-up">
        <Brand name={s.platform_name} logoUrl={s.logo_url} className="mb-8 justify-center" />
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-xl shadow-black/[0.03] sm:p-7">{children}</div>
        {(s.support_email || s.support_phone) && (
          <p className="mt-6 text-center text-xs text-muted">
            Suporte: {[s.support_email, s.support_phone].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}
