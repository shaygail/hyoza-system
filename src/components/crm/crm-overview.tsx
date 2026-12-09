"use client";

import Link from "next/link";
import { CrmShell } from "@/components/crm/crm-shell";

export function CrmOverview({
  summary,
}: {
  summary: {
    accounts: number;
    contacts: number;
    openDeals: number;
    openPipelineAmount: number;
    wonThisMonth: number;
    wonAmount: number;
    dueActivities: number;
  };
}) {
  const cards = [
    { label: "Active accounts", value: summary.accounts, href: "/app/crm/accounts" },
    { label: "Contacts", value: summary.contacts, href: "/app/crm/contacts" },
    {
      label: "Open pipeline",
      value: `$${summary.openPipelineAmount.toLocaleString("en-NZ", { maximumFractionDigits: 0 })}`,
      meta: `${summary.openDeals} deals`,
      href: "/app/crm/pipeline",
    },
    {
      label: "Won this month",
      value: `$${summary.wonAmount.toLocaleString("en-NZ", { maximumFractionDigits: 0 })}`,
      meta: `${summary.wonThisMonth} deals`,
      href: "/app/crm/pipeline",
    },
    { label: "Due activities", value: summary.dueActivities, href: "/app/crm/activities" },
  ];

  return (
    <CrmShell
      title="Customer relationships"
      subtitle="Accounts, contacts, and sales pipeline — connected to service desk and contracts."
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="rounded-lg border border-slate-200 bg-white p-4 shadow-[var(--shadow-card)] transition hover:border-ourcloud-200 hover:shadow-[var(--shadow-md)]"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {card.label}
            </div>
            <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{card.value}</div>
            {"meta" in card && card.meta && (
              <div className="mt-1 text-xs text-slate-500">{card.meta}</div>
            )}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <QuickLink
          href="/app/crm/accounts"
          title="Accounts"
          body="Customer and prospect organisations, contracts, and tickets in one place."
        />
        <QuickLink
          href="/app/crm/pipeline"
          title="Pipeline"
          body="Track MSP opportunities from lead to won — M365, hosted, projects."
        />
        <QuickLink
          href="/app/crm/activities"
          title="Follow-ups"
          body="Calls, meetings, and tasks so nothing slips between sales and support."
        />
      </div>
    </CrmShell>
  );
}

function QuickLink({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link
      href={href}
      className="group rounded-lg border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)] transition hover:border-ourcloud-300"
    >
      <div className="text-sm font-semibold text-slate-900 group-hover:text-ourcloud-700">{title}</div>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
    </Link>
  );
}
