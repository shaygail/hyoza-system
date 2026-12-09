import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getCrmSummary } from "@/domain/crm";
import { CrmOverview } from "@/components/crm/crm-overview";
import { redirect } from "next/navigation";

export default async function CrmPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!(await hasPermission(session.user.id, "customers.view"))) {
    return <p className="text-sm text-slate-600">You do not have access to CRM.</p>;
  }

  const summary = await getCrmSummary(session.user.tenantId);
  return <CrmOverview summary={summary} />;
}
