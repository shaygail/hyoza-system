import { redirect } from "next/navigation";

/** Customers list moved into CRM accounts. */
export default function CustomersPage() {
  redirect("/app/crm/accounts");
}
