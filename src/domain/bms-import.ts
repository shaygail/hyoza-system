import { prisma } from "@/lib/prisma";
import {
  type BmsAccountRow,
  type BmsContractRow,
  type BmsContractLineRow,
  includedMinutesFromBmsSlaName,
  mapBmsBillingCycle,
  mapBmsContractStatus,
  mapBmsContractType,
  mapBmsIssueInvoiceOn,
} from "@/domain/bms-migration";

export type BmsImportPayload = {
  accounts?: BmsAccountRow[];
  products?: {
    externalId?: string | null;
    code?: string | null;
    name: string;
    description?: string | null;
    productType?: string;
    defaultUnitCost?: number;
    defaultUnitPrice?: number;
  }[];
  contracts?: BmsContractRow[];
};

export type BmsImportCounts = {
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

export type BmsImportResult = {
  dryRun: boolean;
  counts: BmsImportCounts;
};

function emptyCounts(): BmsImportCounts {
  return {
    accountsCreated: 0,
    accountsUpdated: 0,
    productsCreated: 0,
    productsUpdated: 0,
    contractsCreated: 0,
    contractsUpdated: 0,
    linesWritten: 0,
    skipped: 0,
    warnings: [],
  };
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value || !String(value).trim()) return null;
  const raw = String(value).trim();
  // BMS often exports DD/MM/YYYY
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function normaliseAccountType(value: string | null | undefined): string {
  if (!value) return "customer";
  return value.trim().toLowerCase().replace(/\s+/g, "_");
}

/** Minimal RFC4180-ish CSV parser (handles quotes and commas). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    // skip fully empty rows
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };

  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      pushField();
      continue;
    }
    if (ch === "\n") {
      pushField();
      pushRow();
      continue;
    }
    if (ch === "\r") continue;
    field += ch;
  }
  pushField();
  pushRow();

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cols[idx] ?? "").trim();
    });
    return obj;
  });
}

function truthy(v: string | undefined): boolean {
  if (!v) return false;
  return ["1", "true", "yes", "y"].includes(v.toLowerCase());
}

function num(v: string | undefined, fallback = 0): number {
  if (v == null || v === "") return fallback;
  const n = Number(String(v).replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : fallback;
}

/** Flat BMS-style contract export: one row per contract line (or header-only if no product). */
export function contractsFromFlatCsv(rows: Record<string, string>[]): BmsContractRow[] {
  const byId = new Map<string, BmsContractRow>();

  for (const r of rows) {
    const externalId = r.externalId || r.ExternalId || r.ContractId || "";
    const contractNumber = r.contractNumber || r.ContractNumber || "";
    if (!externalId && !contractNumber) continue;
    const key = externalId || contractNumber;

    let contract = byId.get(key);
    if (!contract) {
      contract = {
        externalId: externalId || contractNumber,
        contractNumber: contractNumber || externalId,
        name: r.name || r.Contract || r.ContractName || contractNumber,
        accountExternalId: r.accountExternalId || r.AccountExternalId || r.AccountId || r.AccountCode || "",
        contractType: r.contractType || r.ContractType || "Recurring Services",
        status: r.status || r.Status || "Active",
        billingCycle: r.billingCycle || r.BillingCycle || "Monthly",
        issueInvoiceOn: r.issueInvoiceOn || r.IssueInvoiceOn || "End of Billing Cycle",
        slaName: r.slaName || r.SLA || r.Sla || null,
        referenceNumber: r.referenceNumber || r.ReferenceNumber || null,
        isDefaultForServiceDesk: truthy(r.isDefaultForServiceDesk || r.DefaultContract),
        isTaxable: r.isTaxable ? truthy(r.isTaxable) : true,
        billingPrice: r.billingPrice || r.ContractPrice ? num(r.billingPrice || r.ContractPrice) : null,
        startDate: r.startDate || r.From || r.StartDate || "",
        endDate: r.endDate || r.To || r.EndDate || null,
        lines: [],
      };
      byId.set(key, contract);
    }

    const productName = r.productName || r.ServiceName || r.LineName || "";
    if (productName) {
      const line: BmsContractLineRow = {
        externalId: r.lineExternalId || r.LineExternalId || undefined,
        productName,
        productCode: r.productCode || r.ProductCode || null,
        description: r.lineDescription || r.Description || null,
        quantity: num(r.quantity || r.Units || r.Quantity, 1),
        unitCost: num(r.unitCost || r.UnitCost, 0),
        unitPrice: num(r.unitPrice || r.UnitPrice || r.TotalPrice, 0),
        effectiveDate: r.effectiveDate || r.EffectiveDate || undefined,
        sortOrder: r.sortOrder ? Number(r.sortOrder) : undefined,
      };
      // If unitPrice is 0 but TotalPrice/quantity given as total only, keep as-is
      contract.lines.push(line);
    }
  }

  return [...byId.values()];
}

export function accountsFromCsv(rows: Record<string, string>[]): BmsAccountRow[] {
  return rows
    .map((r) => ({
      externalId: r.externalId || r.ExternalId || r.AccountId || r.accountCode || r.AccountCode || "",
      accountCode: r.accountCode || r.AccountCode || null,
      name: r.name || r.Account || r.AccountName || "",
      accountType: r.accountType || r.AccountType || "Customer",
      parentExternalId: r.parentExternalId || r.ParentAccountId || null,
      accountManagerEmail: r.accountManagerEmail || r.AccountManagerEmail || null,
      status: (r.status || r.Active || "active").toLowerCase().includes("inactive") ||
        (r.Active || "").toLowerCase() === "no"
        ? ("inactive" as const)
        : ("active" as const),
    }))
    .filter((a) => a.externalId && a.name);
}

export function productsFromCsv(rows: Record<string, string>[]) {
  return rows
    .map((r) => ({
      externalId: r.externalId || r.ExternalId || null,
      code: r.code || r.Code || r.productCode || null,
      name: r.name || r.ServiceName || r.ProductName || "",
      description: r.description || r.Description || null,
      productType: r.productType || r.ProductType || "service",
      defaultUnitCost: num(r.defaultUnitCost || r.DefaultUnitCost, 0),
      defaultUnitPrice: num(r.defaultUnitPrice || r.DefaultUnitPrice || r.UnitPrice, 0),
    }))
    .filter((p) => p.name);
}

export async function importBmsData(
  tenantId: string,
  payload: BmsImportPayload,
  options: { dryRun?: boolean } = {}
): Promise<BmsImportResult> {
  const dryRun = options.dryRun ?? false;
  const counts = emptyCounts();

  const accounts = payload.accounts ?? [];
  const products = payload.products ?? [];
  const contracts = payload.contracts ?? [];

  // --- Products ---
  const productIdByKey = new Map<string, string>();
  for (const p of products) {
    const existing = p.externalId
      ? await prisma.billingProduct.findFirst({ where: { tenantId, externalId: p.externalId } })
      : p.code
        ? await prisma.billingProduct.findFirst({ where: { tenantId, code: p.code } })
        : await prisma.billingProduct.findFirst({ where: { tenantId, name: p.name } });

    if (existing) {
      counts.productsUpdated++;
      productIdByKey.set(p.externalId || p.code || p.name, existing.id);
      if (!dryRun) {
        await prisma.billingProduct.update({
          where: { id: existing.id },
          data: {
            name: p.name,
            code: p.code ?? existing.code,
            description: p.description ?? existing.description,
            productType: p.productType ?? existing.productType,
            defaultUnitCost: p.defaultUnitCost ?? existing.defaultUnitCost,
            defaultUnitPrice: p.defaultUnitPrice ?? existing.defaultUnitPrice,
            externalId: p.externalId ?? existing.externalId,
            isActive: true,
          },
        });
      }
    } else {
      counts.productsCreated++;
      if (!dryRun) {
        const created = await prisma.billingProduct.create({
          data: {
            tenantId,
            name: p.name,
            code: p.code ?? null,
            description: p.description ?? null,
            productType: p.productType ?? "service",
            defaultUnitCost: p.defaultUnitCost ?? 0,
            defaultUnitPrice: p.defaultUnitPrice ?? 0,
            externalId: p.externalId ?? null,
          },
        });
        productIdByKey.set(p.externalId || p.code || p.name, created.id);
      } else {
        productIdByKey.set(p.externalId || p.code || p.name, `dry:${p.name}`);
      }
    }
  }

  // Infer products from contract lines
  for (const c of contracts) {
    for (const line of c.lines) {
      const key = line.productCode || line.productName;
      if (productIdByKey.has(key)) continue;
      const existing = line.productCode
        ? await prisma.billingProduct.findFirst({ where: { tenantId, code: line.productCode } })
        : await prisma.billingProduct.findFirst({ where: { tenantId, name: line.productName } });
      if (existing) {
        productIdByKey.set(key, existing.id);
        continue;
      }
      counts.productsCreated++;
      if (!dryRun) {
        const created = await prisma.billingProduct.create({
          data: {
            tenantId,
            name: line.productName,
            code: line.productCode ?? null,
            defaultUnitPrice: line.unitPrice,
            defaultUnitCost: line.unitCost ?? 0,
            productType: "service",
          },
        });
        productIdByKey.set(key, created.id);
      } else {
        productIdByKey.set(key, `dry:${key}`);
      }
    }
  }

  // --- Accounts (pass 1: upsert without parent) ---
  const orgIdByExternal = new Map<string, string>();
  const users = await prisma.user.findMany({ where: { tenantId }, select: { id: true, email: true } });
  const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), u.id]));

  for (const a of accounts) {
    if (!a.externalId || !a.name) {
      counts.skipped++;
      counts.warnings.push(`Skipped account with missing id/name: ${JSON.stringify(a)}`);
      continue;
    }
    const managerId = a.accountManagerEmail
      ? userByEmail.get(a.accountManagerEmail.toLowerCase()) ?? null
      : null;
    if (a.accountManagerEmail && !managerId) {
      counts.warnings.push(`Account manager not found: ${a.accountManagerEmail} (${a.name})`);
    }

    const existing = await prisma.organisation.findFirst({
      where: { tenantId, externalId: a.externalId },
    });

    if (existing) {
      counts.accountsUpdated++;
      orgIdByExternal.set(a.externalId, existing.id);
      if (!dryRun) {
        await prisma.organisation.update({
          where: { id: existing.id },
          data: {
            name: a.name,
            accountCode: a.accountCode ?? existing.accountCode,
            accountType: normaliseAccountType(a.accountType),
            accountManagerId: managerId,
            status: a.status === "inactive" ? "inactive" : "active",
          },
        });
      }
    } else {
      counts.accountsCreated++;
      if (!dryRun) {
        const created = await prisma.organisation.create({
          data: {
            tenantId,
            name: a.name,
            externalId: a.externalId,
            accountCode: a.accountCode ?? null,
            accountType: normaliseAccountType(a.accountType),
            accountManagerId: managerId,
            status: a.status === "inactive" ? "inactive" : "active",
          },
        });
        orgIdByExternal.set(a.externalId, created.id);
      } else {
        orgIdByExternal.set(a.externalId, `dry:${a.externalId}`);
      }
    }
  }

  // Pass 2: parent links
  if (!dryRun) {
    for (const a of accounts) {
      if (!a.parentExternalId) continue;
      const childId = orgIdByExternal.get(a.externalId);
      const parentId = orgIdByExternal.get(a.parentExternalId);
      if (!childId || !parentId) {
        // try resolve parent already in DB
        const parent = await prisma.organisation.findFirst({
          where: { tenantId, externalId: a.parentExternalId },
        });
        if (childId && parent) {
          await prisma.organisation.update({
            where: { id: childId },
            data: { parentOrganisationId: parent.id },
          });
        } else {
          counts.warnings.push(`Parent not found for ${a.name}: ${a.parentExternalId}`);
        }
        continue;
      }
      await prisma.organisation.update({
        where: { id: childId },
        data: { parentOrganisationId: parentId },
      });
    }
  }

  // Load any orgs already in DB for contract account lookup
  const allOrgs = await prisma.organisation.findMany({
    where: { tenantId, externalId: { not: null } },
    select: { id: true, externalId: true, accountCode: true },
  });
  for (const o of allOrgs) {
    if (o.externalId) orgIdByExternal.set(o.externalId, o.id);
    if (o.accountCode) orgIdByExternal.set(o.accountCode, o.id);
  }

  const slaPolicies = await prisma.slaPolicy.findMany({
    where: { tenantId },
    select: { id: true, name: true },
  });

  // --- Contracts ---
  for (const c of contracts) {
    const orgId =
      orgIdByExternal.get(c.accountExternalId) ??
      (await prisma.organisation
        .findFirst({
          where: {
            tenantId,
            OR: [{ externalId: c.accountExternalId }, { accountCode: c.accountExternalId }, { name: c.accountExternalId }],
          },
        })
        .then((o) => o?.id));

    if (!orgId) {
      counts.skipped++;
      counts.warnings.push(
        `Skipped contract ${c.contractNumber}: account not found (${c.accountExternalId})`
      );
      continue;
    }

    const includedSupportMinutes = includedMinutesFromBmsSlaName(c.slaName);
    const slaPolicyId =
      c.slaName != null
        ? slaPolicies.find((s) => s.name.toLowerCase() === c.slaName!.toLowerCase())?.id ??
          slaPolicies.find((s) => c.slaName!.toLowerCase().includes(s.name.toLowerCase()))?.id ??
          null
        : null;

    const startDate = parseDate(c.startDate) ?? new Date();
    const endDate = parseDate(c.endDate ?? null);

    const lineCreates = c.lines.map((line, idx) => {
      const productKey = line.productCode || line.productName;
      return {
        billingProductId: productIdByKey.get(productKey)?.startsWith("dry:")
          ? null
          : productIdByKey.get(productKey) ?? null,
        name: line.productName,
        description: line.description ?? null,
        quantity: line.quantity,
        unitCost: line.unitCost ?? 0,
        unitPrice: line.unitPrice,
        lineTotal: Math.round(line.quantity * line.unitPrice * 100) / 100,
        sortOrder: line.sortOrder ?? idx + 1,
        effectiveDate: parseDate(line.effectiveDate) ?? startDate,
        externalId: line.externalId ?? null,
        isActive: true,
      };
    });

    const billingPrice =
      c.billingPrice ??
      (lineCreates.length
        ? Math.round(lineCreates.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100
        : null);

    const existing = await prisma.contract.findFirst({
      where: {
        tenantId,
        OR: [
          ...(c.externalId ? [{ externalId: c.externalId }] : []),
          ...(c.contractNumber ? [{ contractNumber: c.contractNumber }] : []),
        ],
      },
    });

    const header = {
      organisationId: orgId.startsWith("dry:") ? undefined : orgId,
      name: c.name,
      contractType: mapBmsContractType(String(c.contractType)),
      status: mapBmsContractStatus(String(c.status)),
      billingCycle: mapBmsBillingCycle(String(c.billingCycle)),
      issueInvoiceOn: mapBmsIssueInvoiceOn(
        c.issueInvoiceOn ? String(c.issueInvoiceOn) : undefined
      ),
      contractNumber: c.contractNumber,
      externalId: c.externalId,
      referenceNumber: c.referenceNumber ?? null,
      isDefaultForServiceDesk: c.isDefaultForServiceDesk ?? false,
      isTaxable: c.isTaxable ?? true,
      billingPrice,
      includedSupportMinutes,
      slaPolicyId,
      startDate,
      endDate,
    };

    if (dryRun) {
      if (existing) counts.contractsUpdated++;
      else counts.contractsCreated++;
      counts.linesWritten += lineCreates.length;
      if (!orgId || orgId.startsWith("dry:")) {
        // Account would be created in the same import batch
      }
      continue;
    }

    if (!header.organisationId || header.organisationId.startsWith("dry:")) {
      counts.skipped++;
      counts.warnings.push(`Skipped contract ${c.contractNumber}: organisation unresolved`);
      continue;
    }

    if (existing) {
      counts.contractsUpdated++;
      await prisma.$transaction([
        prisma.contractLine.deleteMany({ where: { contractId: existing.id } }),
        prisma.contract.update({
          where: { id: existing.id },
          data: {
            ...header,
            organisationId: header.organisationId,
            lines: { create: lineCreates },
          },
        }),
      ]);
      counts.linesWritten += lineCreates.length;
    } else {
      counts.contractsCreated++;
      await prisma.contract.create({
        data: {
          tenantId,
          ...header,
          organisationId: header.organisationId,
          lines: { create: lineCreates },
        },
      });
      counts.linesWritten += lineCreates.length;
    }
  }

  return { dryRun, counts };
}
