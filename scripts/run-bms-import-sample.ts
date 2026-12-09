import { PrismaClient } from "@prisma/client";
import {
  accountsFromCsv,
  contractsFromFlatCsv,
  importBmsData,
  parseCsv,
} from "../src/domain/bms-import";

const prisma = new PrismaClient();

const ACCOUNTS = `externalId,accountCode,name,accountType,parentExternalId,accountManagerEmail,status
xavi-ext,12910,Xavi Services Ltd,Customer,,admin@ourcloud.local,active
stll-ext,12915,STLL Haus,Customer,,admin@ourcloud.local,active`;

const CONTRACTS = `externalId,contractNumber,name,accountExternalId,contractType,status,billingCycle,issueInvoiceOn,slaName,isDefaultForServiceDesk,billingPrice,startDate,endDate,productName,productCode,lineDescription,quantity,unitCost,unitPrice,effectiveDate,sortOrder
96309,Cont_836,Recurring Services 1_Xavi Services Ltd,xavi-ext,Recurring Services,Active,Monthly,End of Billing Cycle,Standard SLA,false,185,01/09/2026,30/09/2099,Hosted Server,HOSTED,Hosted Server,1,0,185,01/09/2026,1
96288,Cont_835,Annual Domain_surreyhomes.co.nz,stll-ext,Recurring Services,Active,Yearly,End of Billing Cycle,Standard SLA,false,40,20/09/2026,19/09/2099,Annual Domain,DOMAIN,surreyhomes.co.nz,1,0,40,20/09/2026,1`;

async function main() {
  const tenant = await prisma.tenant.findFirst({ where: { slug: "ourcloud" } });
  if (!tenant) throw new Error("No ourcloud tenant — run npm run db:seed first");

  const payload = {
    accounts: accountsFromCsv(parseCsv(ACCOUNTS)),
    contracts: contractsFromFlatCsv(parseCsv(CONTRACTS)),
  };

  console.log("— Dry run —");
  const preview = await importBmsData(tenant.id, payload, { dryRun: true });
  console.log(JSON.stringify(preview, null, 2));

  console.log("\n— Importing —");
  const result = await importBmsData(tenant.id, payload, { dryRun: false });
  console.log(JSON.stringify(result, null, 2));

  const contracts = await prisma.contract.findMany({
    where: { tenantId: tenant.id, contractNumber: { in: ["Cont_836", "Cont_835"] } },
    include: {
      organisation: { select: { name: true, accountCode: true, externalId: true } },
      lines: true,
    },
  });
  console.log("\n— Imported contracts —");
  for (const c of contracts) {
    console.log(
      `${c.contractNumber} | ${c.organisation.name} | ${c.contractType} | $${c.billingPrice} | ${c.lines.length} line(s)`
    );
    for (const l of c.lines) {
      console.log(`   - ${l.name} × ${l.quantity} @ $${l.unitPrice} = $${l.lineTotal}`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
