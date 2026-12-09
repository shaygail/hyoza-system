import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { listAccounts } from "@/domain/crm";
import { AccountsBoard } from "@/components/crm/accounts-board";
import { redirect } from "next/navigation";

export default async function CrmAccountsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!(await hasPermission(session.user.id, "customers.view"))) {
    return <p className="text-sm text-slate-600">You do not have access to CRM.</p>;
  }

  const accounts = await listAccounts(session.user.tenantId);
  const canEdit = await hasPermission(session.user.id, "customers.edit");
  return <AccountsBoard accounts={accounts} canEdit={canEdit} />;
}
