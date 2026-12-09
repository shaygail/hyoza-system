import { Suspense } from "react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listTickets, type TicketView } from "@/domain/tickets";
import { getUserSecurityLevel } from "@/domain/security";
import { TicketSearch } from "@/components/tickets/ticket-search";

const VIEWS: TicketView[] = ["my", "unassigned", "open", "in_progress", "waiting", "breaching", "all", "resolved"];

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const params = await searchParams;
  const view = VIEWS.includes(params.view as TicketView) ? (params.view as TicketView) : "my";
  const session = await auth();
  const tenantId = session?.user?.tenantId;

  let kpis = {
    mine: 0,
    unassigned: 0,
    open: 0,
    inProgress: 0,
    waiting: 0,
    slaBreaching: 0,
    totalOpen: 0,
  };
  let initialTickets: {
    id: string;
    ticketNumber: string;
    subject: string;
    organisation: { name: string };
    status: { name: string; color: string; code?: string; category?: string };
    priority: { name: string; color: string };
    assignee: { name: string } | null;
    ticketType?: { name: string } | null;
    category?: { name: string } | null;
    resolutionDueAt?: string | null;
    updatedAt: string;
  }[] = [];

  if (tenantId && session?.user) {
    const now = new Date();
    const userId = session.user.id;
    const level = await getUserSecurityLevel(userId);
    const visible = { minSecurityLevel: { lte: level } };
    const active = () => ({ category: { in: ["open", "waiting"] as ("open" | "waiting")[] } });
    const [mine, unassigned, open, inProgress, waiting, slaBreaching, totalOpen, tickets] = await Promise.all([
      prisma.ticket.count({
        where: { tenantId, deletedAt: null, assigneeId: userId, status: active(), ...visible },
      }),
      prisma.ticket.count({
        where: { tenantId, deletedAt: null, assigneeId: null, status: active(), ...visible },
      }),
      prisma.ticket.count({
        where: { tenantId, deletedAt: null, status: { code: "open" }, ...visible },
      }),
      prisma.ticket.count({
        where: { tenantId, deletedAt: null, status: { code: "in_progress" }, ...visible },
      }),
      prisma.ticket.count({
        where: { tenantId, deletedAt: null, status: { category: "waiting" }, ...visible },
      }),
      prisma.ticket.count({
        where: {
          tenantId,
          deletedAt: null,
          status: active(),
          resolutionDueAt: { lt: now },
          ...visible,
        },
      }),
      prisma.ticket.count({
        where: { tenantId, deletedAt: null, status: active(), ...visible },
      }),
      listTickets(tenantId, view, userId, { maxSecurityLevel: level }),
    ]);
    kpis = { mine, unassigned, open, inProgress, waiting, slaBreaching, totalOpen };
    initialTickets = tickets.map((ticket) => ({
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      subject: ticket.subject,
      organisation: { name: ticket.organisation.name },
      status: {
        name: ticket.status.name,
        color: ticket.status.color,
        code: ticket.status.code,
        category: ticket.status.category,
      },
      priority: { name: ticket.priority.name, color: ticket.priority.color },
      assignee: ticket.assignee ? { name: ticket.assignee.name } : null,
      ticketType: ticket.ticketType ? { name: ticket.ticketType.name } : null,
      category: ticket.category ? { name: ticket.category.name } : null,
      resolutionDueAt: ticket.resolutionDueAt?.toISOString() ?? null,
      updatedAt: ticket.updatedAt.toISOString(),
    }));
  }

  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading tickets…</p>}>
      <TicketSearch key={view} initialView={view} initialTickets={initialTickets} kpis={kpis} />
    </Suspense>
  );
}
