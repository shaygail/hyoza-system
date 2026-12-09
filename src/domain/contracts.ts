import { prisma } from "@/lib/prisma";

/** Aligns with BMS contract types + existing HYOZA names. */
export type ContractType =
  | "block_hours"
  | "retainer"
  | "tm"
  | "recurring_services"
  | "fixed_price";

export type ContractStatus = "draft" | "active" | "paused" | "expired" | "cancelled";
export type BillingCycle = "weekly" | "monthly" | "quarterly" | "yearly" | "contract_length";
export type IssueInvoiceOn = "beginning" | "end";

export type ContractLineInput = {
  billingProductId?: string | null;
  name: string;
  description?: string | null;
  quantity?: number;
  unitCost?: number;
  unitPrice: number;
  sortOrder?: number;
  effectiveDate?: string;
  endDate?: string | null;
  isActive?: boolean;
  externalId?: string | null;
};

const contractIncludes = {
  organisation: { select: { id: true, name: true, accountCode: true, externalId: true } },
  rateCard: { include: { lines: { include: { workType: true } } } },
  slaPolicy: true,
  lines: {
    where: { isActive: true },
    orderBy: { sortOrder: "asc" as const },
    include: { billingProduct: true },
  },
  allowances: { orderBy: { periodStart: "desc" as const }, take: 3 },
};

function lineTotal(quantity: number, unitPrice: number) {
  return Math.round(quantity * unitPrice * 100) / 100;
}

function mapLineCreate(l: ContractLineInput) {
  const quantity = l.quantity ?? 1;
  const unitPrice = l.unitPrice;
  return {
    billingProductId: l.billingProductId ?? null,
    name: l.name,
    description: l.description ?? null,
    quantity,
    unitCost: l.unitCost ?? 0,
    unitPrice,
    lineTotal: lineTotal(quantity, unitPrice),
    sortOrder: l.sortOrder ?? 0,
    effectiveDate: l.effectiveDate ? new Date(l.effectiveDate) : new Date(),
    endDate: l.endDate ? new Date(l.endDate) : null,
    isActive: l.isActive ?? true,
    externalId: l.externalId ?? null,
  };
}

export async function listContracts(tenantId: string, filters?: { organisationId?: string; status?: string }) {
  return prisma.contract.findMany({
    where: {
      tenantId,
      ...(filters?.organisationId ? { organisationId: filters.organisationId } : {}),
      ...(filters?.status ? { status: filters.status } : {}),
    },
    include: contractIncludes,
    orderBy: { createdAt: "desc" },
  });
}

export async function getContract(tenantId: string, id: string) {
  return prisma.contract.findFirst({
    where: { id, tenantId },
    include: {
      ...contractIncludes,
      allowances: { orderBy: { periodStart: "desc" } },
      billingPeriods: { orderBy: { startDate: "desc" }, take: 6 },
    },
  });
}

export async function getActiveContractForOrganisation(tenantId: string, organisationId: string) {
  return prisma.contract.findFirst({
    where: {
      tenantId,
      organisationId,
      status: "active",
      OR: [{ endDate: null }, { endDate: { gte: new Date() } }],
    },
    include: {
      rateCard: { include: { lines: { include: { workType: true } } } },
      lines: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, include: { billingProduct: true } },
    },
    orderBy: [{ isDefaultForServiceDesk: "desc" }, { createdAt: "desc" }],
  });
}

export async function getContractUsage(tenantId: string, contractId: string, month?: Date) {
  const contract = await prisma.contract.findFirst({ where: { id: contractId, tenantId } });
  if (!contract) return null;

  const start = month
    ? new Date(month.getFullYear(), month.getMonth(), 1)
    : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59);

  const entries = await prisma.timeEntry.findMany({
    where: {
      tenantId,
      contractId,
      isBillable: true,
      status: { in: ["submitted", "approved"] },
      createdAt: { gte: start, lte: end },
    },
  });

  const usedMinutes = entries.reduce((sum, e) => sum + e.durationMinutes, 0);
  const allowance = contract.includedSupportMinutes ?? contract.monthlyMinutes ?? null;

  return {
    contract,
    usedMinutes,
    allowanceMinutes: allowance,
    remainingMinutes: allowance != null ? Math.max(0, allowance - usedMinutes) : null,
    overageMinutes: allowance != null ? Math.max(0, usedMinutes - allowance) : 0,
    periodStart: start,
    periodEnd: end,
  };
}

export async function createContract(
  tenantId: string,
  data: {
    organisationId: string;
    name: string;
    contractType?: ContractType;
    status?: ContractStatus;
    currency?: string;
    notes?: string;
    monthlyMinutes?: number;
    includedSupportMinutes?: number;
    retainerAmount?: number;
    overageHourlyRate?: number;
    rateCardId?: string;
    slaPolicyId?: string;
    responseMinutes?: number;
    resolutionMinutes?: number;
    startDate?: string;
    endDate?: string;
    minSecurityLevel?: number;
    contractNumber?: string;
    externalId?: string;
    referenceNumber?: string;
    billingCycle?: BillingCycle;
    issueInvoiceOn?: IssueInvoiceOn;
    isDefaultForServiceDesk?: boolean;
    isTaxable?: boolean;
    lines?: ContractLineInput[];
  }
) {
  const lines = data.lines?.map(mapLineCreate) ?? [];
  const billingPrice =
    lines.length > 0 ? Math.round(lines.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100 : data.retainerAmount ?? null;

  return prisma.contract.create({
    data: {
      tenantId,
      organisationId: data.organisationId,
      name: data.name,
      contractType: data.contractType ?? "block_hours",
      status: data.status ?? "draft",
      currency: data.currency ?? "NZD",
      notes: data.notes,
      monthlyMinutes: data.monthlyMinutes,
      includedSupportMinutes: data.includedSupportMinutes,
      retainerAmount: data.retainerAmount,
      overageHourlyRate: data.overageHourlyRate,
      billingPrice,
      rateCardId: data.rateCardId,
      slaPolicyId: data.slaPolicyId,
      responseMinutes: data.responseMinutes,
      resolutionMinutes: data.resolutionMinutes,
      minSecurityLevel: data.minSecurityLevel ?? 1,
      startDate: data.startDate ? new Date(data.startDate) : new Date(),
      endDate: data.endDate ? new Date(data.endDate) : null,
      contractNumber: data.contractNumber,
      externalId: data.externalId,
      referenceNumber: data.referenceNumber,
      billingCycle: data.billingCycle ?? "monthly",
      issueInvoiceOn: data.issueInvoiceOn ?? "end",
      isDefaultForServiceDesk: data.isDefaultForServiceDesk ?? false,
      isTaxable: data.isTaxable ?? true,
      lines: lines.length ? { create: lines } : undefined,
    },
    include: contractIncludes,
  });
}

export async function updateContract(
  tenantId: string,
  id: string,
  data: Partial<{
    name: string;
    contractType: ContractType;
    status: ContractStatus;
    currency: string;
    notes: string | null;
    monthlyMinutes: number | null;
    includedSupportMinutes: number | null;
    retainerAmount: number | null;
    overageHourlyRate: number | null;
    rateCardId: string | null;
    slaPolicyId: string | null;
    responseMinutes: number | null;
    resolutionMinutes: number | null;
    startDate: string;
    endDate: string | null;
    minSecurityLevel: number;
    contractNumber: string | null;
    referenceNumber: string | null;
    billingCycle: BillingCycle;
    issueInvoiceOn: IssueInvoiceOn;
    isDefaultForServiceDesk: boolean;
    isTaxable: boolean;
    billingPrice: number | null;
  }>
) {
  const existing = await prisma.contract.findFirst({ where: { id, tenantId } });
  if (!existing) throw new Error("Contract not found");

  return prisma.contract.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.contractType !== undefined ? { contractType: data.contractType } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.currency !== undefined ? { currency: data.currency } : {}),
      ...(data.notes !== undefined ? { notes: data.notes } : {}),
      ...(data.monthlyMinutes !== undefined ? { monthlyMinutes: data.monthlyMinutes } : {}),
      ...(data.includedSupportMinutes !== undefined
        ? { includedSupportMinutes: data.includedSupportMinutes }
        : {}),
      ...(data.retainerAmount !== undefined ? { retainerAmount: data.retainerAmount } : {}),
      ...(data.overageHourlyRate !== undefined ? { overageHourlyRate: data.overageHourlyRate } : {}),
      ...(data.rateCardId !== undefined ? { rateCardId: data.rateCardId } : {}),
      ...(data.slaPolicyId !== undefined ? { slaPolicyId: data.slaPolicyId } : {}),
      ...(data.responseMinutes !== undefined ? { responseMinutes: data.responseMinutes } : {}),
      ...(data.resolutionMinutes !== undefined ? { resolutionMinutes: data.resolutionMinutes } : {}),
      ...(data.minSecurityLevel !== undefined ? { minSecurityLevel: data.minSecurityLevel } : {}),
      ...(data.startDate !== undefined ? { startDate: new Date(data.startDate) } : {}),
      ...(data.endDate !== undefined ? { endDate: data.endDate ? new Date(data.endDate) : null } : {}),
      ...(data.contractNumber !== undefined ? { contractNumber: data.contractNumber } : {}),
      ...(data.referenceNumber !== undefined ? { referenceNumber: data.referenceNumber } : {}),
      ...(data.billingCycle !== undefined ? { billingCycle: data.billingCycle } : {}),
      ...(data.issueInvoiceOn !== undefined ? { issueInvoiceOn: data.issueInvoiceOn } : {}),
      ...(data.isDefaultForServiceDesk !== undefined
        ? { isDefaultForServiceDesk: data.isDefaultForServiceDesk }
        : {}),
      ...(data.isTaxable !== undefined ? { isTaxable: data.isTaxable } : {}),
      ...(data.billingPrice !== undefined ? { billingPrice: data.billingPrice } : {}),
    },
    include: contractIncludes,
  });
}

export async function replaceContractLines(tenantId: string, contractId: string, lines: ContractLineInput[]) {
  const contract = await prisma.contract.findFirst({ where: { id: contractId, tenantId } });
  if (!contract) throw new Error("Contract not found");

  const mapped = lines.map(mapLineCreate);
  const billingPrice = Math.round(mapped.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;

  await prisma.$transaction([
    prisma.contractLine.deleteMany({ where: { contractId } }),
    prisma.contract.update({
      where: { id: contractId },
      data: {
        billingPrice,
        lines: { create: mapped },
      },
    }),
  ]);

  return getContract(tenantId, contractId);
}

export async function listBillingProducts(tenantId: string) {
  return prisma.billingProduct.findMany({
    where: { tenantId, isActive: true },
    orderBy: { name: "asc" },
  });
}

export async function upsertBillingProduct(
  tenantId: string,
  data: {
    name: string;
    code?: string | null;
    description?: string | null;
    productType?: string;
    defaultUnitCost?: number;
    defaultUnitPrice?: number;
    externalId?: string | null;
  }
) {
  if (data.externalId) {
    const existing = await prisma.billingProduct.findFirst({
      where: { tenantId, externalId: data.externalId },
    });
    if (existing) {
      return prisma.billingProduct.update({
        where: { id: existing.id },
        data: {
          name: data.name,
          code: data.code ?? existing.code,
          description: data.description ?? existing.description,
          productType: data.productType ?? existing.productType,
          defaultUnitCost: data.defaultUnitCost ?? existing.defaultUnitCost,
          defaultUnitPrice: data.defaultUnitPrice ?? existing.defaultUnitPrice,
          isActive: true,
        },
      });
    }
  }

  return prisma.billingProduct.create({
    data: {
      tenantId,
      name: data.name,
      code: data.code ?? null,
      description: data.description ?? null,
      productType: data.productType ?? "service",
      defaultUnitCost: data.defaultUnitCost ?? 0,
      defaultUnitPrice: data.defaultUnitPrice ?? 0,
      externalId: data.externalId ?? null,
    },
  });
}

export async function listRateCards(tenantId: string) {
  return prisma.rateCard.findMany({
    where: { tenantId },
    include: { lines: { include: { workType: true } } },
    orderBy: { name: "asc" },
  });
}

export async function createRateCard(
  tenantId: string,
  data: {
    name: string;
    isDefault?: boolean;
    lines?: { workTypeId: string; hourlyRate: number; afterHoursMultiplier?: number }[];
  }
) {
  if (data.isDefault) {
    await prisma.rateCard.updateMany({ where: { tenantId }, data: { isDefault: false } });
  }

  return prisma.rateCard.create({
    data: {
      tenantId,
      name: data.name,
      isDefault: data.isDefault ?? false,
      lines: data.lines
        ? {
            create: data.lines.map((l) => ({
              workTypeId: l.workTypeId,
              hourlyRate: l.hourlyRate,
              afterHoursMultiplier: l.afterHoursMultiplier ?? 1.5,
            })),
          }
        : undefined,
    },
    include: { lines: { include: { workType: true } } },
  });
}

/** Backward-compatible aliases used by older agreement routes. */
export async function listServiceAgreements(tenantId: string) {
  const contracts = await listContracts(tenantId);
  return contracts.map((c) => ({
    ...c,
    monthlyMinutesAllowance: c.monthlyMinutes,
    isActive: c.status === "active",
  }));
}

export async function createServiceAgreement(
  tenantId: string,
  data: {
    organisationId: string;
    name: string;
    monthlyMinutesAllowance?: number;
    responseMinutes?: number;
    resolutionMinutes?: number;
  }
) {
  return createContract(tenantId, {
    organisationId: data.organisationId,
    name: data.name,
    contractType: "block_hours",
    status: "active",
    monthlyMinutes: data.monthlyMinutesAllowance,
    responseMinutes: data.responseMinutes,
    resolutionMinutes: data.resolutionMinutes,
  });
}

export async function getOrganisationTimeUsage(
  tenantId: string,
  organisationId: string,
  month?: Date
) {
  const contract = await getActiveContractForOrganisation(tenantId, organisationId);
  if (!contract) {
    return {
      usedMinutes: 0,
      allowanceMinutes: null,
      remainingMinutes: null,
      agreement: null,
      contract: null,
    };
  }
  const usage = await getContractUsage(tenantId, contract.id, month);
  return {
    usedMinutes: usage?.usedMinutes ?? 0,
    allowanceMinutes: usage?.allowanceMinutes ?? null,
    remainingMinutes: usage?.remainingMinutes ?? null,
    agreement: contract,
    contract,
  };
}
