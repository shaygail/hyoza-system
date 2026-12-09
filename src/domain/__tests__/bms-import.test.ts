import { describe, expect, it } from "vitest";
import {
  accountsFromCsv,
  contractsFromFlatCsv,
  parseCsv,
  productsFromCsv,
} from "@/domain/bms-import";
import {
  includedMinutesFromBmsSlaName,
  mapBmsBillingCycle,
  mapBmsContractStatus,
  mapBmsContractType,
} from "@/domain/bms-migration";

describe("parseCsv", () => {
  it("parses quoted commas", () => {
    const rows = parseCsv(`name,notes\n"Acme, Ltd","hello, world"\n`);
    expect(rows).toEqual([{ name: "Acme, Ltd", notes: "hello, world" }]);
  });
});

describe("CSV mappers", () => {
  it("maps accounts", () => {
    const rows = parseCsv(`externalId,accountCode,name,accountType,status
12910,12910,Xavi Services Ltd,Customer,active`);
    expect(accountsFromCsv(rows)[0]).toMatchObject({
      externalId: "12910",
      name: "Xavi Services Ltd",
      accountType: "Customer",
      status: "active",
    });
  });

  it("groups flat contract rows into contracts with lines", () => {
    const csv = `externalId,contractNumber,name,accountExternalId,contractType,status,billingCycle,slaName,startDate,endDate,productName,quantity,unitPrice
96309,Cont_836,Recurring Services 1,12910,Recurring Services,Active,Monthly,Standard SLA 2 Hours Free Monthly Ticket Support,01/09/2026,30/09/2099,Hosted Server,1,185
96309,Cont_836,Recurring Services 1,12910,Recurring Services,Active,Monthly,Standard SLA 2 Hours Free Monthly Ticket Support,01/09/2026,30/09/2099,Backup,2,40`;
    const contracts = contractsFromFlatCsv(parseCsv(csv));
    expect(contracts).toHaveLength(1);
    expect(contracts[0].contractNumber).toBe("Cont_836");
    expect(contracts[0].lines).toHaveLength(2);
    expect(contracts[0].lines[0]).toMatchObject({ productName: "Hosted Server", unitPrice: 185 });
    expect(includedMinutesFromBmsSlaName(contracts[0].slaName)).toBe(120);
  });

  it("maps products", () => {
    const rows = productsFromCsv(
      parseCsv(`code,name,defaultUnitPrice\nHOSTED,Hosted Server,185`)
    );
    expect(rows[0]).toMatchObject({ code: "HOSTED", name: "Hosted Server", defaultUnitPrice: 185 });
  });
});

describe("BMS field maps", () => {
  it("maps types statuses and cycles", () => {
    expect(mapBmsContractType("Recurring Services")).toBe("recurring_services");
    expect(mapBmsContractType("Retainer By Hours")).toBe("block_hours");
    expect(mapBmsContractStatus("Not Active")).toBe("cancelled");
    expect(mapBmsBillingCycle("Yearly")).toBe("yearly");
  });
});
