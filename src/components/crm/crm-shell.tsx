import { CrmNav } from "@/components/crm/crm-nav";

export function CrmShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-gradient-to-br from-[#0c66e4] via-[#0055cc] to-[#09326c] px-6 py-7 text-white shadow-[var(--shadow-card)]">
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, #ffffff55 0, transparent 40%), radial-gradient(circle at 80% 0%, #85b8ff66 0, transparent 35%)",
          }}
        />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">CRM</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-1.5 max-w-xl text-sm text-white/80">{subtitle}</p>}
          </div>
          {actions && <div className="relative">{actions}</div>}
        </div>
      </div>
      <CrmNav />
      {children}
    </div>
  );
}
