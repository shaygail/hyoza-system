import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/permissions";
import {
  accountsFromCsv,
  contractsFromFlatCsv,
  importBmsData,
  parseCsv,
  productsFromCsv,
  type BmsImportPayload,
} from "@/domain/bms-import";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await requirePermission(session.user.id, "contracts.edit");

  const contentType = request.headers.get("content-type") ?? "";
  const { searchParams } = new URL(request.url);
  const dryRun = searchParams.get("dryRun") === "1" || searchParams.get("dryRun") === "true";

  try {
    let payload: BmsImportPayload = {};

    if (contentType.includes("application/json")) {
      const body = await request.json();
      payload = {
        accounts: body.accounts,
        products: body.products,
        contracts: body.contracts,
      };
      const runDry = dryRun || body.dryRun === true;
      const result = await importBmsData(session.user.tenantId, payload, { dryRun: runDry });
      return NextResponse.json(result);
    }

    // text/csv or multipart with fields: accountsCsv, productsCsv, contractsCsv
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const runDry = dryRun || form.get("dryRun") === "1" || form.get("dryRun") === "true";

      const accountsFile = form.get("accounts");
      const productsFile = form.get("products");
      const contractsFile = form.get("contracts");

      if (accountsFile && typeof accountsFile !== "string") {
        payload.accounts = accountsFromCsv(parseCsv(await accountsFile.text()));
      }
      if (productsFile && typeof productsFile !== "string") {
        payload.products = productsFromCsv(parseCsv(await productsFile.text()));
      }
      if (contractsFile && typeof contractsFile !== "string") {
        payload.contracts = contractsFromFlatCsv(parseCsv(await contractsFile.text()));
      }

      // Also accept pasted CSV fields
      const accountsText = form.get("accountsCsv");
      const productsText = form.get("productsCsv");
      const contractsText = form.get("contractsCsv");
      if (typeof accountsText === "string" && accountsText.trim()) {
        payload.accounts = accountsFromCsv(parseCsv(accountsText));
      }
      if (typeof productsText === "string" && productsText.trim()) {
        payload.products = productsFromCsv(parseCsv(productsText));
      }
      if (typeof contractsText === "string" && contractsText.trim()) {
        payload.contracts = contractsFromFlatCsv(parseCsv(contractsText));
      }

      const result = await importBmsData(session.user.tenantId, payload, { dryRun: runDry });
      return NextResponse.json(result);
    }

    // raw text/csv with ?kind=accounts|products|contracts
    const kind = searchParams.get("kind") ?? "contracts";
    const text = await request.text();
    const rows = parseCsv(text);
    if (kind === "accounts") payload.accounts = accountsFromCsv(rows);
    else if (kind === "products") payload.products = productsFromCsv(rows);
    else payload.contracts = contractsFromFlatCsv(rows);

    const result = await importBmsData(session.user.tenantId, payload, { dryRun });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
