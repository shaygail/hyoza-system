import { prisma } from "@/lib/prisma";
import { logActivity } from "@/domain/activity";
import { applySlaToTicket } from "@/domain/sla";
import { notifyTicketAssigned } from "@/domain/notifications";
import { resolveTeamIdForCategory } from "@/domain/routing";

export async function generateTicketNumber(tenantId: string): Promise<string> {
  const sequence = await prisma.ticketSequence.upsert({
    where: { tenantId },
    update: { nextVal: { increment: 1 } },
    create: { tenantId, nextVal: 1001 },
  });
  return `OCSD-${sequence.nextVal}`;
}

export type TicketView =
  | "all"
  | "my"
  | "unassigned"
  | "open"
  | "in_progress"
  | "waiting"
  | "breaching"
  | "resolved";

export async function listTickets(
  tenantId: string,
  view: TicketView = "all",
  userId?: string,
  options?: { maxSecurityLevel?: number }
) {
  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
    ...(options?.maxSecurityLevel != null
      ? { minSecurityLevel: { lte: options.maxSecurityLevel } }
      : {}),
  };

  switch (view) {
    case "my":
      where.assigneeId = userId;
      where.status = { category: { in: ["open", "waiting"] } };
      break;
    case "unassigned":
      where.assigneeId = null;
      where.status = { category: { in: ["open", "waiting"] } };
      break;
    case "open":
      where.status = { code: "open" };
      break;
    case "in_progress":
      where.status = { code: "in_progress" };
      break;
    case "waiting":
      where.status = { category: "waiting" };
      break;
    case "breaching":
      where.status = { category: { in: ["open", "waiting"] } };
      where.resolutionDueAt = { lt: new Date() };
      break;
    case "all":
      where.status = { category: { in: ["open", "waiting"] } };
      break;
    case "resolved":
      where.status = { category: { in: ["resolved", "closed"] } };
      break;
  }

  return prisma.ticket.findMany({
    where,
    include: {
      organisation: true,
      contact: true,
      assignee: true,
      status: true,
      priority: true,
      ticketType: true,
      category: true,
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function listTicketsForContact(
  tenantId: string,
  contactId: string,
  options?: { excludeTicketId?: string; limit?: number }
) {
  return prisma.ticket.findMany({
    where: {
      tenantId,
      contactId,
      deletedAt: null,
      ...(options?.excludeTicketId ? { id: { not: options.excludeTicketId } } : {}),
    },
    include: { status: true, priority: true },
    orderBy: { updatedAt: "desc" },
    take: options?.limit ?? 10,
  });
}

export async function getTicket(tenantId: string, id: string) {
  return prisma.ticket.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      organisation: true,
      contact: { include: { user: { select: { id: true, name: true, email: true } } } },
      assignee: true,
      team: true,
      status: true,
      priority: true,
      ticketType: true,
      category: true,
      subcategory: true,
      asset: true,
      createdBy: true,
      comments: {
        include: { author: true, onBehalfOfContact: true },
        orderBy: { createdAt: "asc" },
      },
      internalNotes: {
        include: {
          author: true,
          tags: { include: { user: { select: { id: true, name: true, email: true } } } },
        },
        orderBy: { createdAt: "asc" },
      },
      attachments: { include: { uploadedBy: true }, orderBy: { createdAt: "asc" } },
      activities: { include: { actor: true }, orderBy: { createdAt: "asc" } },
      timeEntries: { include: { user: true, workType: true }, orderBy: { createdAt: "desc" } },
      watchers: {
        include: {
          user: { select: { id: true, name: true, email: true } },
          taggedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

export async function createTicket(params: {
  tenantId: string;
  createdById: string;
  subject: string;
  description: string;
  organisationId: string;
  contactId?: string;
  assigneeId?: string;
  teamId?: string;
  priorityId: string;
  ticketTypeId: string;
  categoryId?: string;
  subcategoryId?: string;
  assetId?: string;
  source?: string;
}) {
  const defaultStatus = await prisma.workflowStatus.findFirst({
    where: {
      workflow: { tenantId: params.tenantId, isDefault: true },
      code: "open",
    },
  });

  if (!defaultStatus) throw new Error("Default workflow status not found");

  const ticketNumber = await generateTicketNumber(params.tenantId);

  const teamId =
    params.teamId ??
    (params.categoryId ? await resolveTeamIdForCategory(params.tenantId, params.categoryId) : undefined);

  const ticket = await prisma.ticket.create({
    data: {
      tenantId: params.tenantId,
      ticketNumber,
      subject: params.subject,
      description: params.description,
      organisationId: params.organisationId,
      contactId: params.contactId,
      assigneeId: params.assigneeId,
      teamId,
      statusId: defaultStatus.id,
      priorityId: params.priorityId,
      ticketTypeId: params.ticketTypeId,
      categoryId: params.categoryId,
      subcategoryId: params.subcategoryId,
      assetId: params.assetId,
      source: params.source ?? "agent",
      createdById: params.createdById,
    },
    include: {
      organisation: true,
      status: true,
      priority: true,
      ticketType: true,
      assignee: true,
    },
  });

  await logActivity({
    ticketId: ticket.id,
    actorId: params.createdById,
    eventType: "ticket.created",
    visibility: "customer",
  });

  if (params.assigneeId) {
    const assignee = await prisma.user.findUnique({ where: { id: params.assigneeId } });
    await logActivity({
      ticketId: ticket.id,
      actorId: params.createdById,
      eventType: "ticket.assigned",
      payload: { assignee: assignee?.name },
      visibility: "customer",
    });
    await notifyTicketAssigned(ticket.id, params.assigneeId, ticket.ticketNumber, ticket.subject);
  }

  await applySlaToTicket(params.tenantId, ticket.id, params.priorityId);

  const priority = await prisma.priority.findUnique({ where: { id: params.priorityId } });
  const { runAutomationRules } = await import("@/domain/automation");
  await runAutomationRules(params.tenantId, "ticket.created", ticket.id, {
    source: params.source ?? "agent",
    priorityCode: priority?.code,
    subject: params.subject,
  });

  return ticket;
}

export async function updateTicket(
  tenantId: string,
  ticketId: string,
  actorId: string,
  data: {
    subject?: string;
    description?: string;
    assigneeId?: string | null;
    teamId?: string | null;
    priorityId?: string;
    contactId?: string | null;
    categoryId?: string | null;
    assetId?: string | null;
  }
) {
  const existing = await prisma.ticket.findFirst({ where: { id: ticketId, tenantId } });
  if (!existing) throw new Error("Ticket not found");

  const updateData = { ...data };

  if (data.categoryId !== undefined) {
    updateData.teamId = data.categoryId
      ? await resolveTeamIdForCategory(tenantId, data.categoryId)
      : null;
  }

  const ticket = await prisma.ticket.update({
    where: { id: ticketId },
    data: updateData,
    include: { assignee: true, priority: true, status: true, team: true, category: true },
  });

  if (data.assigneeId !== undefined && data.assigneeId !== existing.assigneeId) {
    await logActivity({
      ticketId,
      actorId,
      eventType: existing.assigneeId ? "ticket.reassigned" : "ticket.assigned",
      payload: { assignee: ticket.assignee?.name ?? "Unassigned" },
      visibility: "customer",
    });
  }

  if (data.assigneeId !== undefined && data.assigneeId !== existing.assigneeId && data.assigneeId) {
    await notifyTicketAssigned(ticketId, data.assigneeId, existing.ticketNumber, existing.subject);
  }

  if (data.priorityId && data.priorityId !== existing.priorityId) {
    const oldPriority = await prisma.priority.findUnique({ where: { id: existing.priorityId } });
    const newPriority = await prisma.priority.findUnique({ where: { id: data.priorityId } });
    await logActivity({
      ticketId,
      actorId,
      eventType: "priority.changed",
      payload: { from: oldPriority?.name, to: newPriority?.name },
      visibility: "internal",
    });
  }

  if (data.categoryId !== undefined && data.categoryId !== existing.categoryId) {
    const oldCategory = existing.categoryId
      ? await prisma.category.findUnique({ where: { id: existing.categoryId } })
      : null;
    const newCategory = data.categoryId
      ? await prisma.category.findUnique({ where: { id: data.categoryId } })
      : null;
    await logActivity({
      ticketId,
      actorId,
      eventType: "category.changed",
      payload: { from: oldCategory?.name ?? "None", to: newCategory?.name ?? "None" },
      visibility: "internal",
    });
  }

  if (updateData.teamId !== undefined && updateData.teamId !== existing.teamId) {
    const newTeam = updateData.teamId
      ? await prisma.team.findUnique({ where: { id: updateData.teamId } })
      : null;
    await logActivity({
      ticketId,
      actorId,
      eventType: "team.changed",
      payload: { team: newTeam?.name ?? "None" },
      visibility: "internal",
    });
  }

  return ticket;
}

export async function transitionTicket(
  tenantId: string,
  ticketId: string,
  actorId: string,
  transitionId: string,
  fields?: Record<string, string>
) {
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, tenantId },
    include: { status: true },
  });
  if (!ticket) throw new Error("Ticket not found");

  const transition = await prisma.workflowTransition.findUnique({
    where: { id: transitionId },
    include: { fromStatus: true, toStatus: true },
  });
  if (!transition || transition.fromStatusId !== ticket.statusId) {
    throw new Error("Invalid transition");
  }

  const requiredFields: string[] = JSON.parse(transition.requiredFields);
  for (const field of requiredFields) {
    if (!fields?.[field]) {
      throw new Error(`Field required: ${field}`);
    }
  }

  const updateData: Record<string, unknown> = {
    statusId: transition.toStatusId,
  };

  if (fields?.resolution_summary) {
    updateData.resolutionSummary = fields.resolution_summary;
  }

  if (transition.toStatus.code === "resolved") {
    updateData.resolvedAt = new Date();
  }
  if (transition.toStatus.code === "closed") {
    updateData.closedAt = new Date();
  }
  if (transition.toStatus.code === "in_progress" && ticket.resolvedAt) {
    updateData.resolvedAt = null;
    updateData.closedAt = null;
  }

  const updated = await prisma.ticket.update({
    where: { id: ticketId },
    data: updateData,
    include: { status: true, assignee: true, priority: true, ticketType: true },
  });

  const { handleSlaOnStatusChange } = await import("@/domain/sla-engine");
  await handleSlaOnStatusChange(
    ticketId,
    transition.fromStatus.pausesSla,
    transition.toStatus.pausesSla
  );

  const { runAutomationRules } = await import("@/domain/automation");
  await runAutomationRules(tenantId, "status.changed", ticketId, {
    fromStatus: transition.fromStatus.code,
    toStatus: transition.toStatus.code,
    priorityCode: updated.priority.code,
    ticketTypeCode: updated.ticketType.code,
  });

  await logActivity({
    ticketId,
    actorId,
    eventType: "status.changed",
    payload: { from: transition.fromStatus.name, to: transition.toStatus.name },
    visibility: "customer",
  });

  if (transition.toStatus.code === "resolved") {
    await logActivity({ ticketId, actorId, eventType: "ticket.resolved", visibility: "customer" });
  }
  if (transition.toStatus.code === "closed") {
    await logActivity({ ticketId, actorId, eventType: "ticket.closed", visibility: "customer" });
  }
  if (transition.name === "Reopen") {
    await logActivity({ ticketId, actorId, eventType: "ticket.reopened", visibility: "customer" });
  }

  const { notifyCustomerOfStatusChange } = await import("@/domain/guest-portal");
  await notifyCustomerOfStatusChange(ticketId, transition.toStatus.name);

  return updated;
}

export async function getAvailableTransitions(ticketId: string) {
  const { getAvailableTransitionsForTicket } = await import("@/domain/workflows");
  return getAvailableTransitionsForTicket(ticketId);
}

export async function getDashboardStats(tenantId: string, userId: string) {
  const { getSlaAtRiskTickets } = await import("@/domain/sla");
  const { getUserSecurityLevel } = await import("@/domain/security");
  const level = await getUserSecurityLevel(userId);
  const visible = () => ({ minSecurityLevel: { lte: level } });
  const active = () => ({ category: { in: ["open", "waiting"] as ("open" | "waiting")[] } });
  const now = new Date();

  const [myOpen, unassigned, breached, resolved, recent, slaAtRisk, statuses, grouped] = await Promise.all([
    prisma.ticket.count({
      where: {
        tenantId,
        assigneeId: userId,
        deletedAt: null,
        status: active(),
        ...visible(),
      },
    }),
    prisma.ticket.count({
      where: {
        tenantId,
        assigneeId: null,
        deletedAt: null,
        status: active(),
        ...visible(),
      },
    }),
    prisma.ticket.count({
      where: {
        tenantId,
        deletedAt: null,
        status: active(),
        resolutionDueAt: { lt: now },
        ...visible(),
      },
    }),
    prisma.ticket.count({
      where: {
        tenantId,
        deletedAt: null,
        status: { category: { in: ["resolved", "closed"] } },
        ...visible(),
      },
    }),
    prisma.ticket.findMany({
      where: { tenantId, deletedAt: null, ...visible() },
      include: { organisation: true, status: true, priority: true, assignee: true },
      orderBy: { updatedAt: "desc" },
      take: 10,
    }),
    getSlaAtRiskTickets(tenantId),
    prisma.workflowStatus.findMany({
      where: { workflow: { tenantId, isDefault: true }, category: { in: ["open", "waiting"] } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.ticket.groupBy({
      by: ["statusId"],
      where: { tenantId, deletedAt: null, status: active(), ...visible() },
      _count: { _all: true },
    }),
  ]);

  const countByStatus = new Map(grouped.map((row) => [row.statusId, row._count._all]));
  const byStatus = statuses.map((status) => ({
    id: status.id,
    name: status.name,
    code: status.code,
    category: status.category,
    color: status.color,
    count: countByStatus.get(status.id) ?? 0,
  }));

  const myTicketsList = await prisma.ticket.findMany({
    where: {
      tenantId,
      assigneeId: userId,
      deletedAt: null,
      status: active(),
      ...visible(),
    },
    include: { organisation: true, status: true, priority: true },
    orderBy: { updatedAt: "desc" },
    take: 10,
  });

  return {
    myOpen,
    unassigned,
    recent,
    myTickets: myTicketsList,
    slaAtRisk,
    summary: {
      byStatus,
      allOpen: byStatus.reduce((sum, status) => sum + status.count, 0),
      unassigned,
      breached,
      resolved,
    },
  };
}
