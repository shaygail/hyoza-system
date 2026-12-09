import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { listAccounts, listOpportunities } from "@/domain/crm";
import { PipelineBoard } from "@/components/crm/pipeline-board";
import { redirect } from "next/navigation";

export default async function CrmPipelinePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!(await hasPermission(session.user.id, "customers.view"))) {
    return <p className="text-sm text-slate-600">You do not have access to CRM.</p>;
  }

  const [opportunities, accounts] = await Promise.all([
    listOpportunities(session.user.tenantId),
    listAccounts(session.user.tenantId),
  ]);
  const canEdit = await hasPermission(session.user.id, "customers.edit");

  return (
    <PipelineBoard
      opportunities={opportunities.map((o) => ({
        ...o,
        expectedCloseAt: o.expectedCloseAt?.toISOString() ?? null,
      }))}
      organisations={accounts.map((a) => ({ id: a.id, name: a.name }))}
      canEdit={canEdit}
    />
  );
}
