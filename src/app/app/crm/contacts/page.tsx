import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { listContacts } from "@/domain/crm";
import { ContactsDirectory } from "@/components/crm/contacts-directory";
import { redirect } from "next/navigation";

export default async function CrmContactsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!(await hasPermission(session.user.id, "customers.view"))) {
    return <p className="text-sm text-slate-600">You do not have access to CRM.</p>;
  }

  const contacts = await listContacts(session.user.tenantId);
  return <ContactsDirectory contacts={contacts} />;
}
