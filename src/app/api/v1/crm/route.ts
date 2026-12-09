import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import {
  completeActivity,
  createActivity,
  createOpportunity,
  createSite,
  getCrmSummary,
  listAccounts,
  listActivities,
  listContacts,
  listOpportunities,
  listSites,
  updateOpportunity,
} from "@/domain/crm";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await requirePermission(session.user.id, "customers.view");

  const { searchParams } = new URL(request.url);
  const resource = searchParams.get("resource") ?? "summary";
  const tenantId = session.user.tenantId;

  switch (resource) {
    case "summary":
      return NextResponse.json(await getCrmSummary(tenantId));
    case "accounts":
      return NextResponse.json(await listAccounts(tenantId));
    case "contacts":
      return NextResponse.json(await listContacts(tenantId, searchParams.get("q") ?? undefined));
    case "opportunities":
      return NextResponse.json(
        await listOpportunities(tenantId, {
          stage: searchParams.get("stage") ?? undefined,
          organisationId: searchParams.get("organisationId") ?? undefined,
        })
      );
    case "activities":
      return NextResponse.json(
        await listActivities(tenantId, {
          organisationId: searchParams.get("organisationId") ?? undefined,
          openOnly: searchParams.get("openOnly") === "1",
        })
      );
    case "sites": {
      const organisationId = searchParams.get("organisationId");
      if (!organisationId) return NextResponse.json({ error: "organisationId required" }, { status: 400 });
      return NextResponse.json(await listSites(tenantId, organisationId));
    }
    default:
      return NextResponse.json({ error: "Unknown resource" }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await requirePermission(session.user.id, "customers.edit");

  const body = await request.json();
  const tenantId = session.user.tenantId;

  try {
    switch (body.action) {
      case "createOpportunity":
        return NextResponse.json(await createOpportunity(tenantId, body), { status: 201 });
      case "updateOpportunity":
        return NextResponse.json(await updateOpportunity(tenantId, body.id, body));
      case "createActivity":
        return NextResponse.json(
          await createActivity(tenantId, { ...body, ownerId: body.ownerId ?? session.user.id }),
          { status: 201 }
        );
      case "completeActivity":
        return NextResponse.json(await completeActivity(tenantId, body.id));
      case "createSite":
        return NextResponse.json(await createSite(tenantId, body), { status: 201 });
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
