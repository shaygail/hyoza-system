"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SoftBadge } from "@/components/ui/badge";
import { PriorityIcon } from "@/components/ui/jira";
import { formatDate } from "@/lib/utils";
import { Settings2, Plus } from "lucide-react";
import { DEFAULT_DASHBOARD_WIDGETS, type DashboardWidgetId } from "@/domain/dashboard";

const WIDGET_META: Record<DashboardWidgetId, { label: string; description: string }> = {
  myOpen: { label: "My tickets", description: "Open and waiting tickets assigned to you" },
  unassigned: { label: "Unassigned", description: "Tickets waiting for assignment" },
  slaAtRisk: { label: "SLA At Risk", description: "Tickets approaching SLA breach" },
  recent: { label: "Recently Updated", description: "Count of recently updated tickets" },
  myTickets: { label: "My Tickets List", description: "List of your open tickets" },
};

interface StatusCount {
  id: string;
  name: string;
  code: string;
  category: string;
  color: string;
  count: number;
}

interface Stats {
  myOpen: number;
  unassigned: number;
  summary: {
    byStatus: StatusCount[];
    allOpen: number;
    unassigned: number;
    breached: number;
    resolved: number;
  };
  slaAtRisk: { id: string; ticketNumber: string; subject: string; resolutionDueAt: string | null }[];
  recent: { length: number };
  myTickets: {
    id: string;
    ticketNumber: string;
    subject: string;
    updatedAt: string;
    organisation: { name: string };
    status: { name: string; color: string };
    priority: { name: string; color: string };
  }[];
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function EditableDashboard({ stats, userName }: { stats: Stats; userName: string }) {
  const [layout, setLayout] = useState<DashboardWidgetId[]>([...DEFAULT_DASHBOARD_WIDGETS]);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/v1/dashboard/layout")
      .then((r) => r.json())
      .then((d) => setLayout(d.layout));
  }, []);

  async function saveLayout() {
    setSaving(true);
    await fetch("/api/v1/dashboard/layout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layout }),
    });
    setSaving(false);
    setEditMode(false);
  }

  function toggleWidget(id: DashboardWidgetId) {
    setLayout((prev) =>
      prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]
    );
  }

  const show = (id: DashboardWidgetId) => layout.includes(id);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            {greeting()}, {userName}
          </h1>
          <p className="text-sm text-slate-500">The whole queue, split by status, then the tickets assigned to you.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => (editMode ? saveLayout() : setEditMode(true))} disabled={saving}>
            <Settings2 className="mr-2 h-4 w-4" />
            {editMode ? (saving ? "Saving..." : "Done") : "Customise"}
          </Button>
          <Link href="/app/tickets/new">
            <Button><Plus className="mr-2 h-4 w-4" />New Ticket</Button>
          </Link>
        </div>
      </div>

      {editMode && (
        <div className="rounded-[4px] border border-slate-200 bg-slate-50 p-4">
          <p className="mb-3 text-sm font-semibold text-slate-900">Show or hide sections</p>
          <div className="flex flex-wrap gap-2">
            {(["myOpen", "slaAtRisk", "myTickets"] as const).map((id) => (
              <button
                key={id}
                onClick={() => toggleWidget(id)}
                className={`h-8 rounded-[3px] px-3 text-sm font-medium transition-colors ${
                  show(id)
                    ? "bg-ourcloud-50 text-ourcloud-700 ring-1 ring-ourcloud-400"
                    : "bg-[#091e420f] text-slate-600 hover:bg-[#091e4224]"
                }`}
              >
                {WIDGET_META[id].label}
              </button>
            ))}
          </div>
        </div>
      )}

      <AllTicketsSummary summary={stats.summary} />

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Your work</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {show("myOpen") && (
            <StatCard label="My tickets" value={stats.myOpen} href="/app/tickets?view=my" hint="Assigned to you" />
          )}
          {show("slaAtRisk") && (
            <StatCard
              label="Due soon"
              value={stats.slaAtRisk.length}
              href="#sla-at-risk"
              alert={stats.slaAtRisk.length > 0}
              hint="Due within 4 hours, or already late"
            />
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {show("slaAtRisk") && stats.slaAtRisk.length > 0 && (
          <Gadget id="sla-at-risk" title="SLA at risk" count={stats.slaAtRisk.length}>
            {stats.slaAtRisk.map((ticket) => (
              <Link
                key={ticket.id}
                href={`/app/tickets/${ticket.id}`}
                className="flex items-center gap-3 px-4 py-2 hover:bg-slate-100"
              >
                <span className="w-24 shrink-0 text-sm text-ourcloud-700">{ticket.ticketNumber}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-900">{ticket.subject}</span>
                {ticket.resolutionDueAt && (
                  <span className="shrink-0 text-xs text-slate-500">{formatDate(ticket.resolutionDueAt)}</span>
                )}
              </Link>
            ))}
          </Gadget>
        )}

        {show("myTickets") && (
          <Gadget title="Assigned to me" count={stats.myTickets.length}>
            {stats.myTickets.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500">No open tickets assigned to you.</p>
            ) : (
              stats.myTickets.map((ticket) => (
                <Link
                  key={ticket.id}
                  href={`/app/tickets/${ticket.id}`}
                  className="flex items-center gap-3 px-4 py-2 hover:bg-slate-100"
                >
                  <PriorityIcon name={ticket.priority.name} />
                  <span className="w-24 shrink-0 text-sm text-ourcloud-700">{ticket.ticketNumber}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-900">{ticket.subject}</p>
                    <p className="truncate text-xs text-slate-500">{ticket.organisation.name}</p>
                  </div>
                  <SoftBadge color={ticket.status.color}>{ticket.status.name}</SoftBadge>
                </Link>
              ))
            )}
          </Gadget>
        )}
      </div>
    </div>
  );
}

/** Jira dashboard gadget: bordered panel with a title bar. */
function Gadget({ id, title, count, children }: { id?: string; title: string; count: number; children: React.ReactNode }) {
  return (
    <section id={id} className="rounded-[4px] border border-slate-200">
      <h2 className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
        {title}
        <span className="rounded-full bg-slate-200 px-1.5 text-xs font-semibold text-slate-700">{count}</span>
      </h2>
      <div className="max-h-[420px] overflow-y-auto py-1">{children}</div>
    </section>
  );
}

function viewForStatus(status: StatusCount) {
  if (status.code === "open") return "/app/tickets?view=open";
  if (status.code === "in_progress") return "/app/tickets?view=in_progress";
  if (status.category === "waiting") return "/app/tickets?view=waiting";
  return "/app/tickets?view=all";
}

/** Status totals for the whole queue. The status counts add up to the open total. */
function AllTicketsSummary({ summary }: { summary: Stats["summary"] }) {
  return (
    <section className="rounded-[4px] border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">All tickets</h2>
        <p className="text-sm text-slate-500">
          <span className="font-semibold text-slate-900">{summary.allOpen}</span> open. The coloured statuses add up to this.
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.byStatus.map((status) => (
          <Link
            key={status.id}
            href={viewForStatus(status)}
            className="rounded-[4px] border border-slate-200 bg-white px-3 py-3 transition-colors hover:bg-slate-50"
            style={{ borderTopColor: status.color, borderTopWidth: 3 }}
          >
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: status.color }} />
              {status.name}
            </p>
            <p className="mt-1 text-[28px] font-medium leading-9 text-slate-900">{status.count}</p>
          </Link>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Unassigned" value={summary.unassigned} href="/app/tickets?view=unassigned" hint="Still open, with no owner" />
        <StatCard
          label="SLA breached"
          value={summary.breached}
          href="/app/tickets?view=breaching"
          alert={summary.breached > 0}
          hint="Already past the due time"
        />
        <StatCard label="Resolved" value={summary.resolved} href="/app/tickets?view=resolved" hint="Finished, so not in the open total" />
      </div>
    </section>
  );
}

function StatCard({
  label,
  value,
  href,
  alert,
  hint,
}: {
  label: string;
  value: number;
  href: string;
  alert?: boolean;
  hint?: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-[4px] border border-slate-200 bg-white p-4 transition-colors hover:bg-slate-50"
    >
      <p className="text-sm font-semibold text-slate-600">{label}</p>
      <p className={`mt-1 text-[28px] font-medium leading-9 ${alert ? "text-[#c9372c]" : "text-slate-900"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Link>
  );
}
