import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { listAccounts, listActivities } from "@/domain/crm";
import { ActivitiesBoard } from "@/components/crm/activities-board";
import { redirect } from "next/navigation";

export default async function CrmActivitiesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!(await hasPermission(session.user.id, "customers.view"))) {
    return <p className="text-sm text-slate-600">You do not have access to CRM.</p>;
  }

  const [activities, accounts] = await Promise.all([
    listActivities(session.user.tenantId),
    listAccounts(session.user.tenantId),
  ]);
  const canEdit = await hasPermission(session.user.id, "customers.edit");

  return (
    <ActivitiesBoard
      activities={activities.map((a) => ({
        ...a,
        dueAt: a.dueAt?.toISOString() ?? null,
        completedAt: a.completedAt?.toISOString() ?? null,
      }))}
      organisations={accounts.map((a) => ({ id: a.id, name: a.name }))}
      canEdit={canEdit}
    />
  );
}
