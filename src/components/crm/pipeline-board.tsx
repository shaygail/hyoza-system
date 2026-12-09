"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CrmShell } from "@/components/crm/crm-shell";
import { OPPORTUNITY_STAGES, type OpportunityStage } from "@/domain/crm";

const STAGE_LABEL: Record<OpportunityStage, string> = {
  lead: "Lead",
  qualified: "Qualified",
  proposal: "Proposal",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
};

type Opp = {
  id: string;
  name: string;
  stage: string;
  amount: number;
  currency: string;
  probability: number;
  expectedCloseAt: string | null;
  organisation: { id: string; name: string };
  owner: { id: string; name: string } | null;
};

type OrgOption = { id: string; name: string };

export function PipelineBoard({
  opportunities,
  organisations,
  canEdit,
}: {
  opportunities: Opp[];
  organisations: OrgOption[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    organisationId: organisations[0]?.id ?? "",
    amount: "",
    stage: "lead" as OpportunityStage,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const byStage = useMemo(() => {
    const map = Object.fromEntries(OPPORTUNITY_STAGES.map((s) => [s, [] as Opp[]])) as Record<
      OpportunityStage,
      Opp[]
    >;
    for (const o of opportunities) {
      const stage = (OPPORTUNITY_STAGES.includes(o.stage as OpportunityStage)
        ? o.stage
        : "lead") as OpportunityStage;
      map[stage].push(o);
    }
    return map;
  }, [opportunities]);

  async function createDeal() {
    if (!form.name.trim() || !form.organisationId) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/v1/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "createOpportunity",
        name: form.name,
        organisationId: form.organisationId,
        amount: Number(form.amount) || 0,
        stage: form.stage,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Failed");
      return;
    }
    setShowForm(false);
    setForm({ name: "", organisationId: organisations[0]?.id ?? "", amount: "", stage: "lead" });
    router.refresh();
  }

  async function moveStage(id: string, stage: OpportunityStage) {
    await fetch("/api/v1/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "updateOpportunity", id, stage }),
    });
    router.refresh();
  }

  const openTotal = opportunities
    .filter((o) => o.stage !== "won" && o.stage !== "lost")
    .reduce((s, o) => s + o.amount, 0);

  return (
    <CrmShell
      title="Pipeline"
      subtitle={`Open pipeline $${openTotal.toLocaleString("en-NZ")} · drag stages with the buttons on each card`}
      actions={
        canEdit ? (
          <Button
            className="bg-white text-ourcloud-700 hover:bg-white/90"
            onClick={() => setShowForm(!showForm)}
          >
            {showForm ? "Cancel" : "New opportunity"}
          </Button>
        ) : undefined
      }
    >
      {showForm && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Name
            <Input
              className="w-56"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. M365 Business Premium"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Account
            <select
              className="flex h-9 w-56 rounded-[3px] border border-slate-200 bg-white px-2 text-sm"
              value={form.organisationId}
              onChange={(e) => setForm({ ...form, organisationId: e.target.value })}
            >
              {organisations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-slate-600">
            Amount (NZD)
            <Input
              className="w-32"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="0"
            />
          </label>
          <Button disabled={busy} onClick={createDeal}>
            Create
          </Button>
          {error && <p className="w-full text-sm text-red-600">{error}</p>}
        </div>
      )}

      <div className="flex gap-3 overflow-x-auto pb-2">
        {OPPORTUNITY_STAGES.filter((s) => s !== "lost").map((stage) => (
          <div
            key={stage}
            className="w-72 shrink-0 rounded-lg border border-slate-200 bg-slate-50/80"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {STAGE_LABEL[stage]}
              </span>
              <span className="text-xs tabular-nums text-slate-500">{byStage[stage].length}</span>
            </div>
            <div className="space-y-2 p-2">
              {byStage[stage].map((opp) => (
                <div
                  key={opp.id}
                  className="rounded-[4px] border border-slate-200 bg-white p-3 shadow-[var(--shadow-sm)]"
                >
                  <div className="text-sm font-semibold text-slate-900">{opp.name}</div>
                  <Link
                    href={`/app/crm/accounts/${opp.organisation.id}`}
                    className="mt-0.5 block text-xs text-ourcloud-700 hover:underline"
                  >
                    {opp.organisation.name}
                  </Link>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                    <span className="font-medium tabular-nums">
                      ${opp.amount.toLocaleString("en-NZ")}
                    </span>
                    <span>{opp.probability}%</span>
                  </div>
                  {canEdit && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {OPPORTUNITY_STAGES.filter((s) => s !== stage && s !== "lost").map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => moveStage(opp.id, s)}
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        >
                          → {STAGE_LABEL[s]}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => moveStage(opp.id, "lost")}
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium text-red-500 hover:bg-red-50"
                      >
                        Lost
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {byStage[stage].length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-slate-400">No deals</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </CrmShell>
  );
}
