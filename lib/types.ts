export type Role = "client" | "contractor";
export type MilestoneTerms = {
  title: string;
  amountKobo: string;
  acceptanceCriteria: string;
  dueDate: string;
};
export type FundingPolicy = {
  milestoneIndex: string;
  issuer: string;
  units: string;
  fundBy: string;
  abandonAfter: string;
  refundWindowSeconds: string;
};
export type FundingEntry = {
  policy: FundingPolicy;
  registration: string;
  activation: string | null;
  completion: string | null;
  cancelled: boolean;
};
export type Terms = {
  projectId: string;
  scope: string;
  materialsResponsibility: string;
  laborResponsibility: string;
  disputePath: string;
  totalKobo: string;
  milestones: MilestoneTerms[];
  testFundingPolicy?: FundingPolicy[] | null;
};
export type Evidence = {
  sha256: string;
  storageReference: string;
  notes: string;
  submittedAt: string;
};
export type Progress = {
  stage: string;
  evidence: Evidence[];
  reviewReason: string;
  disputeResponse: string;
  paymentReference: string;
};
export type AuditEntry = {
  actor: string;
  action: string;
  milestoneIndex: string | null;
  reason: string;
  recordedAt: string;
};
export type Agreement = {
  origin: string | null;
  client: string;
  contractor: string;
  terms: Terms;
  progress: Progress[];
  history: AuditEntry[];
  revision: string;
  fundingEntries?: FundingEntry[] | null;
};
export type JointAction = {
  tag: "SettleDispute" | "ChangeTerms" | "FinishJob";
  value: {
    index?: string;
    approved?: boolean;
    explanation?: string;
    replacement?: Terms;
  };
};
export type Payload = Partial<Agreement> & {
  client?: string;
  contractor?: string;
  terms?: Terms;
  expiresAt?: string;
  prior?: Agreement;
  proposedBy?: string;
  action?: JointAction;
  outcome?: string;
  reason?: string;
  projectId?: string;
};
export type Contract = {
  contractId: string;
  templateId: string;
  createArgument: Payload;
  createdAt: string;
  updateId?: string;
};
export const stageLabels: Record<string, string> = {
  Ready: "Ready for work",
  Submitted: "Awaiting review",
  CorrectionRequested: "Correction requested",
  Disputed: "In dispute",
  PaymentDue: "Payment due",
  PaymentSelfReported: "Payment self-reported",
  PaymentAcknowledged: "Payment mutually acknowledged",
  Cancelled: "Cancelled under agreed policy",
};
export function ngn(kobo: string | number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(Number(kobo) / 100);
}
