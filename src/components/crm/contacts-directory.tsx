"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { CrmShell } from "@/components/crm/crm-shell";

type ContactRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  jobTitle: string | null;
  isPrimary: boolean;
  organisation: { id: string; name: string; accountCode: string | null };
};

export function ContactsDirectory({ contacts }: { contacts: ContactRow[] }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.email.toLowerCase().includes(query) ||
        c.organisation.name.toLowerCase().includes(query)
    );
  }, [contacts, q]);

  return (
    <CrmShell title="Contacts" subtitle="People across every account — ready for tickets and opportunities.">
      <Input
        className="max-w-sm"
        placeholder="Search contacts…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[var(--shadow-card)]">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">Name</th>
              <th className="px-4 py-3 text-left">Account</th>
              <th className="px-4 py-3 text-left">Email</th>
              <th className="px-4 py-3 text-left">Phone</th>
              <th className="px-4 py-3 text-left">Role</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((c) => (
              <tr key={c.id} className="hover:bg-ourcloud-50/40">
                <td className="px-4 py-3 font-medium text-slate-900">
                  {c.name}
                  {c.isPrimary && (
                    <span className="ml-2 rounded bg-ourcloud-50 px-1.5 py-0.5 text-[10px] font-semibold text-ourcloud-700">
                      Primary
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/app/crm/accounts/${c.organisation.id}`}
                    className="text-ourcloud-700 hover:underline"
                  >
                    {c.organisation.name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-slate-600">{c.email}</td>
                <td className="px-4 py-3 text-slate-600">{c.phone ?? "—"}</td>
                <td className="px-4 py-3 text-slate-600">{c.jobTitle ?? "—"}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  No contacts found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </CrmShell>
  );
}
