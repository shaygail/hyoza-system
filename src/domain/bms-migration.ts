/**
 * Field map: Kaseya BMS → HYOZA (contracts / accounts).
 * Used by importers; keep in sync with prisma Contract / Organisation / BillingProduct / ContractLine.
 */

export const BMS_CONTRACT_TYPE_MAP = {
  "Recurring Services": "recurring_services",
  "Retainer By Amount": "retainer",
  "Retainer By Hours": "block_hours",
  "Time and Materials": "tm",
  "Fixed Price": "fixed_price",
} as const;

export const BMS_BILLING_CYCLE_MAP = {
  Weekly: "weekly",
  Monthly: "monthly",
  Quarterly: "quarterly",
  Yearly: "yearly",
  "Contract Length": "contract_length",
} as const;

export const BMS_ISSUE_INVOICE_ON_MAP = {
  "Beginning of Billing Cycle": "beginning",
  "End of Billing Cycle": "end",
} as const;

/** BMS Standard SLA free-hour variants → includedSupportMinutes */
export function includedMinutesFromBmsSlaName(slaName: string | null | undefined): number | null {
  if (!slaName) return null;
  const match = slaName.match(/(\d+)\s*Hours?\s+Free/i);
  if (!match) return null;
  return Number(match[1]) * 60;
}

export type BmsAccountRow = {
  externalId: string;
  accountCode?: string | null;
  name: string;
  accountType?: string | null;
  parentExternalId?: string | null;
  accountManagerEmail?: string | null;
  status?: "active" | "inactive";
};

export type BmsContractRow = {
  externalId: string;
  contractNumber: string;
  name: string;
  accountExternalId: string;
  contractType: keyof typeof BMS_CONTRACT_TYPE_MAP | string;
  status: "Active" | "New" | "Not Active" | string;
  billingCycle: keyof typeof BMS_BILLING_CYCLE_MAP | string;
  issueInvoiceOn?: keyof typeof BMS_ISSUE_INVOICE_ON_MAP | string;
  slaName?: string | null;
  referenceNumber?: string | null;
  isDefaultForServiceDesk?: boolean;
  isTaxable?: boolean;
  billingPrice?: number | null;
  startDate: string;
  endDate?: string | null;
  lines: BmsContractLineRow[];
};

export type BmsContractLineRow = {
  externalId?: string;
  productName: string;
  productCode?: string | null;
  description?: string | null;
  quantity: number;
  unitCost?: number;
  unitPrice: number;
  effectiveDate?: string;
  sortOrder?: number;
};

export function mapBmsContractStatus(status: string): "draft" | "active" | "paused" | "expired" | "cancelled" {
  const s = status.toLowerCase();
  if (s === "active") return "active";
  if (s === "new") return "draft";
  if (s === "not active") return "cancelled";
  return "draft";
}

export function mapBmsContractType(type: string): string {
  return (BMS_CONTRACT_TYPE_MAP as Record<string, string>)[type] ?? "recurring_services";
}

export function mapBmsBillingCycle(cycle: string): string {
  return (BMS_BILLING_CYCLE_MAP as Record<string, string>)[cycle] ?? "monthly";
}

export function mapBmsIssueInvoiceOn(value: string | undefined): string {
  if (!value) return "end";
  return (BMS_ISSUE_INVOICE_ON_MAP as Record<string, string>)[value] ?? "end";
}
