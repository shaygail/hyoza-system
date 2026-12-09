import { redirect } from "next/navigation";

/** Account detail still lives under the shared account client; keep one source of truth. */
export default async function CrmAccountDetailRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/app/customers/${id}`);
}
