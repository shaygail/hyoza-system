"use client";

import { useState } from "react";

type ImportResult = {
  dryRun: boolean;
  counts: {
    accountsCreated: number;
    accountsUpdated: number;
    productsCreated: number;
    productsUpdated: number;
    contractsCreated: number;
    contractsUpdated: number;
    linesWritten: number;
    skipped: number;
    warnings: string[];
  };
};

const SAMPLE_ACCOUNTS = `externalId,accountCode,name,accountType,parentExternalId,accountManagerEmail,status
96309,12910,Xavi Services Ltd,Customer,,steve@ourcloud.local,active
96200,12915,STLL Haus,Customer,,shayenne@ourcloud.local,active`;

const SAMPLE_CONTRACTS = `externalId,contractNumber,name,accountExternalId,contractType,status,billingCycle,issueInvoiceOn,slaName,isDefaultForServiceDesk,billingPrice,startDate,endDate,productName,productCode,lineDescription,quantity,unitCost,unitPrice,effectiveDate,sortOrder
96309,Cont_836,Recurring Services 1_Xavi Services Ltd,96309,Recurring Services,Active,Monthly,End of Billing Cycle,Standard SLA,false,185,01/09/2026,30/09/2099,Hosted Server,HOSTED,Hosted Server,1,0,185,01/09/2026,1
96288,Cont_835,Annual Domain_surreyhomes.co.nz,96200,Recurring Services,Active,Yearly,End of Billing Cycle,Standard SLA,false,40,20/09/2026,19/09/2099,Annual Domain,DOMAIN,surreyhomes.co.nz,1,0,40,20/09/2026,1`;

export function BmsImportPanel() {
  const [accountsCsv, setAccountsCsv] = useState("");
  const [contractsCsv, setContractsCsv] = useState("");
  const [productsCsv, setProductsCsv] = useState("");
  const [dryRun, setDryRun] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runImport() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      if (accountsCsv.trim()) form.set("accountsCsv", accountsCsv);
      if (productsCsv.trim()) form.set("productsCsv", productsCsv);
      if (contractsCsv.trim()) form.set("contractsCsv", contractsCsv);
      if (dryRun) form.set("dryRun", "1");

      const res = await fetch(`/api/v1/admin/bms-import?dryRun=${dryRun ? "1" : "0"}`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      setResult(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function loadSamples() {
    setAccountsCsv(SAMPLE_ACCOUNTS);
    setContractsCsv(SAMPLE_CONTRACTS);
    setProductsCsv("");
    setDryRun(true);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">BMS import</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Import Kaseya BMS accounts and contracts (with recurring service lines) into HYOZA.
          Use dry-run first. Upserts by <code className="text-xs">externalId</code> / contract
          number so re-runs are safe.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={loadSamples}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Load sample CSVs
        </button>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
            className="rounded border-slate-300"
          />
          Dry run (no writes)
        </label>
        <button
          type="button"
          disabled={busy || (!accountsCsv.trim() && !contractsCsv.trim() && !productsCsv.trim())}
          onClick={runImport}
          className="rounded-lg bg-ourcloud-600 px-4 py-2 text-sm font-semibold text-white hover:bg-ourcloud-700 disabled:opacity-50"
        >
          {busy ? "Running…" : dryRun ? "Preview import" : "Import now"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <div className="font-semibold text-slate-900">
            {result.dryRun ? "Dry-run preview" : "Import complete"}
          </div>
          <ul className="mt-2 grid gap-1 text-slate-700 sm:grid-cols-2">
            <li>Accounts created: {result.counts.accountsCreated}</li>
            <li>Accounts updated: {result.counts.accountsUpdated}</li>
            <li>Products created: {result.counts.productsCreated}</li>
            <li>Products updated: {result.counts.productsUpdated}</li>
            <li>Contracts created: {result.counts.contractsCreated}</li>
            <li>Contracts updated: {result.counts.contractsUpdated}</li>
            <li>Lines written: {result.counts.linesWritten}</li>
            <li>Skipped: {result.counts.skipped}</li>
          </ul>
          {result.counts.warnings.length > 0 && (
            <div className="mt-3">
              <div className="font-medium text-amber-800">Warnings</div>
              <ul className="mt-1 max-h-40 list-disc space-y-1 overflow-auto pl-5 text-amber-900">
                {result.counts.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-1">
        <CsvBox
          label="Accounts CSV"
          hint="externalId, accountCode, name, accountType, parentExternalId, accountManagerEmail, status"
          value={accountsCsv}
          onChange={setAccountsCsv}
        />
        <CsvBox
          label="Products CSV (optional)"
          hint="Products are also inferred from contract lines"
          value={productsCsv}
          onChange={setProductsCsv}
        />
        <CsvBox
          label="Contracts CSV (flat: one row per line)"
          hint="Include productName/unitPrice columns for recurring lines"
          value={contractsCsv}
          onChange={setContractsCsv}
        />
      </div>
    </div>
  );
}

function CsvBox({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-800">{label}</span>
      <span className="block text-xs text-slate-500">{hint}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={8}
        spellCheck={false}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 shadow-sm focus:border-ourcloud-500 focus:outline-none focus:ring-1 focus:ring-ourcloud-500"
        placeholder="Paste CSV export here…"
      />
    </label>
  );
}
