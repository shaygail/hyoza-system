"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CrmShell } from "@/components/crm/crm-shell";
import { formatDate } from "@/lib/utils";

type Activity = {
  id: string;
  subject: string;
  activityType: string;
  dueAt: string | null;
  completedAt: string | null;
  organisation: { id: string; name: string } | null;
  owner: { name: string } | null;
};

type OrgOption = { id: string; name: string };

export function ActivitiesBoard({
  activities,
  organisations,
  canEdit,
}: {
  activities: Activity[];
  organisations: OrgOption[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    subject: "",
    activityType: "task",
    organisationId: organisations[0]?.id ?? "",
    dueAt: "",
  });

  async function create() {
    if (!form.subject.trim()) return;
    await fetch("/api/v1/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "createActivity",
        subject: form.subject,
        activityType: form.activityType,
        organisationId: form.organisationId || undefined,
        dueAt: form.dueAt || undefined,
      }),
    });
    setShowForm(false);
    setForm({ subject: "", activityType: "task", organisationId: organisations[0]?.id ?? "", dueAt: "" });
    router.refresh();
  }

  async function complete(id: string) {
    await fetch("/api/v1/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "completeActivity", id }),
    });
    router.refresh();
  }

  return (
    <CrmShell
      title="Activities"
      subtitle="Follow-ups across accounts — calls, meetings, and tasks."
      actions={
        canEdit ? (
          <Button className="bg-white text-ourcloud-700 hover:bg-white/90" onClick={() => setShowForm(!showForm)}>
            {showForm ? "Cancel" : "Log activity"}
          </Button>
        ) : undefined
      }
    >
      {showForm && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <Input
            className="w-64"
            placeholder="Subject"
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
          />
          <select
            className="h-9 rounded-[3px] border border-slate-200 px-2 text-sm"
            value={form.activityType}
            onChange={(e) => setForm({ ...form, activityType: e.target.value })}
          >
            <option value="task">Task</option>
            <option value="call">Call</option>
            <option value="email">Email</option>
            <option value="meeting">Meeting</option>
            <option value="note">Note</option>
          </select>
          <select
            className="h-9 max-w-[14rem] rounded-[3px] border border-slate-200 px-2 text-sm"
            value={form.organisationId}
            onChange={(e) => setForm({ ...form, organisationId: e.target.value })}
          >
            {organisations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <Input
            type="date"
            className="w-40"
            value={form.dueAt}
            onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
          />
          <Button onClick={create}>Save</Button>
        </div>
      )}

      <div className="space-y-2">
        {activities.map((a) => (
          <div
            key={a.id}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white px-4 py-3 shadow-[var(--shadow-card)] ${
              a.completedAt ? "border-slate-100 opacity-60" : "border-slate-200"
            }`}
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                  {a.activityType}
                </span>
                <span className="font-medium text-slate-900">{a.subject}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {a.organisation ? (
                  <Link href={`/app/crm/accounts/${a.organisation.id}`} className="text-ourcloud-700 hover:underline">
                    {a.organisation.name}
                  </Link>
                ) : (
                  "No account"
                )}
                {a.dueAt && <> · Due {formatDate(a.dueAt)}</>}
                {a.owner && <> · {a.owner.name}</>}
              </div>
            </div>
            {canEdit && !a.completedAt && (
              <Button variant="secondary" onClick={() => complete(a.id)}>
                Complete
              </Button>
            )}
            {a.completedAt && <span className="text-xs font-medium text-emerald-700">Done</span>}
          </div>
        ))}
        {activities.length === 0 && (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-500">
            No activities yet. Log a follow-up to get started.
          </p>
        )}
      </div>
    </CrmShell>
  );
}
