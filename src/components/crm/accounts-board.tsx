"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CrmShell } from "@/components/crm/crm-shell";

type Account = {
  id: string;
  name: string;
  accountCode: string | null;
  accountType: string;
  status: string;
  email: string | null;
  accountManager: { name: string } | null;
  _count: { contacts: number; tickets: number; contracts: number; opportunities: number };
};

export function AccountsBoard({ accounts, canEdit }: { accounts: Account[]; canEdit: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [accountCode, setAccountCode] = useState("");
  const [error, setError] = useState("");

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return accounts.filter((a) => {
      if (typeFilter !== "all" && a.accountType !== typeFilter) return false;
      if (!query) return true;
      return (
        a.name.toLowerCase().includes(query) ||
        (a.accountCode ?? "").toLowerCase().includes(query) ||
        (a.email ?? "").toLowerCase().includes(query)
      );
    });
  }, [accounts, q, typeFilter]);

  async function createOrg() {
    if (!name.trim()) return;
    setError("");
    const res = await fetch("/api/v1/organisations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, accountCode: accountCode || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed to create");
      return;
    }
    router.push(`/app/crm/accounts/${data.id}`);
    router.refresh();
  }

  return (
    <CrmShell
      title="Accounts"
      subtitle="Customers, prospects, and suppliers — linked to tickets and contracts."
      actions={
        canEdit ? (
          <Button
            variant={showForm ? "secondary" : "default"}
            className="bg-white text-ourcloud-700 hover:bg-white/90"
            onClick={() => setShowForm(!showForm)}
          >
            {showForm ? "Cancel" : "New account"}
          </Button>
        ) : undefined
      }
    >
      {showForm && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <Input className="w-64" placeholder="Account name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input
            className="w-40"
            placeholder="Account code"
            value={accountCode}
            onChange={(e) => setAccountCode(e.target.value)}
          />
          <Button onClick={createOrg}>Create</Button>
          {error && <p className="w-full text-sm text-red-600">{error}</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          placeholder="Search accounts…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="h-9 rounded-[3px] border border-slate-200 bg-white px-2 text-sm text-slate-700"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="all">All types</option>
          <option value="customer">Customer</option>
          <option value="prospect">Prospect</option>
          <option value="former_customer">Former customer</option>
          <option value="supplier">Supplier</option>
        </select>
        <span className="text-xs text-slate-500">{filtered.length} accounts</span>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[var(--shadow-card)]">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">Account</th>
              <th className="px-4 py-3 text-left">Type</th>
              <th className="px-4 py-3 text-left">Manager</th>
              <th className="px-4 py-3 text-right">Contacts</th>
              <th className="px-4 py-3 text-right">Deals</th>
              <th className="px-4 py-3 text-right">Tickets</th>
              <th className="px-4 py-3 text-left">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((org) => (
              <tr key={org.id} className="transition hover:bg-ourcloud-50/40">
                <td className="px-4 py-3">
                  <Link href={`/app/crm/accounts/${org.id}`} className="font-medium text-ourcloud-700 hover:underline">
                    {org.name}
                  </Link>
                  <div className="text-xs text-slate-500">{org.accountCode ?? "No code"}</div>
                </td>
                <td className="px-4 py-3 capitalize text-slate-600">
                  {org.accountType.replace(/_/g, " ")}
                </td>
                <td className="px-4 py-3 text-slate-600">{org.accountManager?.name ?? "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{org._count.contacts}</td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{org._count.opportunities}</td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{org._count.tickets}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                      org.status === "active"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {org.status}
                  </span>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                  No accounts match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </CrmShell>
  );
}
