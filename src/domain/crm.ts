import { prisma } from "@/lib/prisma";

export const OPPORTUNITY_STAGES = [
  "lead",
  "qualified",
  "proposal",
  "negotiation",
  "won",
  "lost",
] as const;

export type OpportunityStage = (typeof OPPORTUNITY_STAGES)[number];

export const ACTIVITY_TYPES = ["call", "email", "meeting", "task", "note"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export async function getCrmSummary(tenantId: string) {
  const [accounts, contacts, openPipeline, wonThisMonth, dueActivities] = await Promise.all([
    prisma.organisation.count({ where: { tenantId, status: "active" } }),
    prisma.contact.count({ where: { tenantId } }),
    prisma.crmOpportunity.aggregate({
      where: { tenantId, stage: { notIn: ["won", "lost"] } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.crmOpportunity.aggregate({
      where: {
        tenantId,
        stage: "won",
        updatedAt: { gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) },
      },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.crmActivity.count({
      where: {
        tenantId,
        completedAt: null,
        dueAt: { lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
      },
    }),
  ]);

  return {
    accounts,
    contacts,
    openDeals: openPipeline._count,
    openPipelineAmount: openPipeline._sum.amount ?? 0,
    wonThisMonth: wonThisMonth._count,
    wonAmount: wonThisMonth._sum.amount ?? 0,
    dueActivities,
  };
}

export async function listAccounts(tenantId: string) {
  return prisma.organisation.findMany({
    where: { tenantId },
    include: {
      accountManager: { select: { id: true, name: true, email: true } },
      _count: { select: { contacts: true, tickets: true, contracts: true, opportunities: true } },
    },
    orderBy: { name: "asc" },
  });
}

export async function listContacts(tenantId: string, q?: string) {
  return prisma.contact.findMany({
    where: {
      tenantId,
      ...(q
        ? {
            OR: [
              { name: { contains: q } },
              { email: { contains: q } },
              { organisation: { name: { contains: q } } },
            ],
          }
        : {}),
    },
    include: {
      organisation: { select: { id: true, name: true, accountCode: true } },
    },
    orderBy: { name: "asc" },
    take: 200,
  });
}

export async function listOpportunities(tenantId: string, filters?: { stage?: string; organisationId?: string }) {
  return prisma.crmOpportunity.findMany({
    where: {
      tenantId,
      ...(filters?.stage ? { stage: filters.stage } : {}),
      ...(filters?.organisationId ? { organisationId: filters.organisationId } : {}),
    },
    include: {
      organisation: { select: { id: true, name: true } },
      contact: { select: { id: true, name: true, email: true } },
      owner: { select: { id: true, name: true } },
    },
    orderBy: [{ expectedCloseAt: "asc" }, { updatedAt: "desc" }],
  });
}

export async function createOpportunity(
  tenantId: string,
  data: {
    organisationId: string;
    name: string;
    contactId?: string;
    ownerId?: string;
    stage?: OpportunityStage;
    amount?: number;
    currency?: string;
    probability?: number;
    expectedCloseAt?: string;
    notes?: string;
  }
) {
  return prisma.crmOpportunity.create({
    data: {
      tenantId,
      organisationId: data.organisationId,
      name: data.name,
      contactId: data.contactId,
      ownerId: data.ownerId,
      stage: data.stage ?? "lead",
      amount: data.amount ?? 0,
      currency: data.currency ?? "NZD",
      probability: data.probability ?? 10,
      expectedCloseAt: data.expectedCloseAt ? new Date(data.expectedCloseAt) : null,
      notes: data.notes,
    },
    include: {
      organisation: { select: { id: true, name: true } },
      contact: { select: { id: true, name: true } },
      owner: { select: { id: true, name: true } },
    },
  });
}

export async function updateOpportunity(
  tenantId: string,
  id: string,
  data: Partial<{
    name: string;
    stage: OpportunityStage;
    amount: number;
    probability: number;
    expectedCloseAt: string | null;
    notes: string | null;
    contactId: string | null;
    ownerId: string | null;
  }>
) {
  const existing = await prisma.crmOpportunity.findFirst({ where: { id, tenantId } });
  if (!existing) throw new Error("Opportunity not found");

  return prisma.crmOpportunity.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.stage !== undefined ? { stage: data.stage } : {}),
      ...(data.amount !== undefined ? { amount: data.amount } : {}),
      ...(data.probability !== undefined ? { probability: data.probability } : {}),
      ...(data.expectedCloseAt !== undefined
        ? { expectedCloseAt: data.expectedCloseAt ? new Date(data.expectedCloseAt) : null }
        : {}),
      ...(data.notes !== undefined ? { notes: data.notes } : {}),
      ...(data.contactId !== undefined ? { contactId: data.contactId } : {}),
      ...(data.ownerId !== undefined ? { ownerId: data.ownerId } : {}),
    },
    include: {
      organisation: { select: { id: true, name: true } },
      contact: { select: { id: true, name: true } },
      owner: { select: { id: true, name: true } },
    },
  });
}

export async function listActivities(
  tenantId: string,
  filters?: { organisationId?: string; openOnly?: boolean }
) {
  return prisma.crmActivity.findMany({
    where: {
      tenantId,
      ...(filters?.organisationId ? { organisationId: filters.organisationId } : {}),
      ...(filters?.openOnly ? { completedAt: null } : {}),
    },
    include: {
      organisation: { select: { id: true, name: true } },
      contact: { select: { id: true, name: true } },
      opportunity: { select: { id: true, name: true } },
      owner: { select: { id: true, name: true } },
    },
    orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
    take: 100,
  });
}

export async function createActivity(
  tenantId: string,
  data: {
    subject: string;
    activityType?: ActivityType;
    body?: string;
    organisationId?: string;
    contactId?: string;
    opportunityId?: string;
    ownerId?: string;
    dueAt?: string;
  }
) {
  return prisma.crmActivity.create({
    data: {
      tenantId,
      subject: data.subject,
      activityType: data.activityType ?? "task",
      body: data.body,
      organisationId: data.organisationId,
      contactId: data.contactId,
      opportunityId: data.opportunityId,
      ownerId: data.ownerId,
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
    },
  });
}

export async function completeActivity(tenantId: string, id: string) {
  const existing = await prisma.crmActivity.findFirst({ where: { id, tenantId } });
  if (!existing) throw new Error("Activity not found");
  return prisma.crmActivity.update({
    where: { id },
    data: { completedAt: new Date() },
  });
}

export async function listSites(tenantId: string, organisationId: string) {
  return prisma.crmSite.findMany({
    where: { tenantId, organisationId },
    orderBy: [{ isPrimary: "desc" }, { name: "asc" }],
  });
}

export async function createSite(
  tenantId: string,
  data: {
    organisationId: string;
    name: string;
    address?: string;
    city?: string;
    region?: string;
    postcode?: string;
    notes?: string;
    isPrimary?: boolean;
  }
) {
  return prisma.crmSite.create({
    data: {
      tenantId,
      organisationId: data.organisationId,
      name: data.name,
      address: data.address,
      city: data.city,
      region: data.region,
      postcode: data.postcode,
      notes: data.notes,
      isPrimary: data.isPrimary ?? false,
    },
  });
}
