export interface LoginFailureResponse {
  code: string;
  requiresTwoFactor: boolean;
  requiresCaptcha: boolean;
}

export interface MobileLoginResponse {
  accessToken: string;
  refreshToken: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  twoFactorCode?: string;
  twoFactorRecoveryCode?: string;
  captchaToken?: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  enabled: boolean;
  isFirstLogin: boolean;
  emailConfirmed: boolean;
  twoFactorEnabled: boolean;
  defaultProjectId: string | null;
  notificationChannels: string[];
  languageCode: string;
  isBetaTester: boolean;
}

export interface Project {
  id: string;
  name: string;
  preferredCurrency: string;
  isArchived: boolean;
  isCompany?: boolean;
}

export interface UserProject {
  id: string;
  userId: string;
  project: Project;
  userName: string;
  userEmail: string;
  role: 'Viewer' | 'Manager' | 'Admin';
  accepted: boolean;
}

export interface Category {
  id: string;
  name: string;
  isArchived: boolean;
  displayOrder: number;
  expenses: Expense[];
  totalBudget: number;
  totalWaste: number;
}

export interface Expense {
  id: string;
  name: string;
  date: string;
  /** Gross/original expense amount. Net spend is `netAmount`. */
  amount: number;
  refunds: Refund[];
  refundedAmount: number;
  netAmount: number;
  budget: number;
  isDeductible: boolean;
  attachments: ExpenseAttachment[];
  items: ExpenseItem[];
}

export interface Refund {
  id: string;
  name: string;
  date: string;
  amount: number;
  expenseItemId?: string | null;
}

export interface ExpenseItem {
  id: string;
  name: string;
  date: string;
  amount: number;
  isDeductible: boolean;
  attachments: ExpenseAttachment[];
  refunds?: Refund[];
  refundedAmount?: number;
  netAmount?: number;
}

export type AttachmentType = 'General' | 'DeductibleProof';

export interface Attachment {
  id: string;
  name: string;
  contentType: string;
  size: number;
  attachmentType: AttachmentType;
  isTemporary: boolean;
}

export type ExpenseAttachment = Attachment;

export interface Income {
  id: string;
  name: string;
  date: string;
  amount: number;
  attachments: Attachment[];
  isPaid?: boolean;
  clientName?: string | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
}

export type CompanyInvoiceStatus = 'Unpaid' | 'Overdue' | 'Paid';

export interface CompanyInvoice {
  id: string;
  name: string;
  amount: number;
  clientName: string | null;
  invoiceDate: string;
  dueDate: string | null;
  isPaid: boolean;
  receivedDate: string | null;
  status: CompanyInvoiceStatus;
}

/** Create/update payload: editable invoice fields only, never payment status or date. */
export interface CompanyInvoiceRequest {
  name: string;
  amount: number;
  clientName: string | null;
  invoiceDate: string;
  dueDate: string | null;
}

export interface CompanyInvoiceSummary {
  unpaidCount: number;
  unpaidAmount: number;
  overdueCount: number;
  overdueAmount: number;
  paidCount: number;
  averagePaymentDays: number | null;
}

export interface CompanyProjectResponse {
  id: string;
  name: string;
  preferredCurrency: string;
  isCompany: boolean;
}

export interface PatchOperation {
  op: 'replace' | 'add' | 'remove';
  path: string;
  value?: unknown;
}

export interface CreateProjectRequest {
  name: string;
  preferredCurrency: string;
}

export interface CreateCategoryRequest {
  name: string;
}

export interface CreateExpenseRequest {
  name: string;
  date: string;
  amount: number;
  budget: number;
  isDeductible: boolean;
}

export interface CreateRefundRequest {
  name: string;
  date: string;
  amount: number;
  expenseItemId?: string | null;
}

export interface CreateIncomeRequest {
  name: string;
  date: string;
  amount: number;
  temporaryAttachmentIds?: string[];
}

export interface Plan {
  id: string;
  projectId: string;
  type: string;
  name: string;
  targetAmount: number;
  currentBalance: number;
  remaining: number;
  progress: number;
  isArchived: boolean;
}

export interface PlanEntry {
  id: string;
  planId: string;
  date: string;
  amountSigned: number;
  note: string;
}

export interface CreatePlanRequest {
  type: 'Saving' | 'EmergencyReserve';
  name: string;
  targetAmount: number;
}

export interface CreatePlanEntryRequest {
  date: string;
  amountSigned: number;
  note?: string;
}

export interface CreateExpenseItemRequest {
  name: string;
  date: string;
  amount: number;
  /** Marks the item as tax deductible; the backend accepts unnamed items. */
  isDeductible?: boolean;
}

export interface TaxYearSettingsRequest {
  taxYearType: 'CalendarYear' | 'CustomStartMonth';
  taxYearStartMonth?: number;
  taxYearStartDay?: number;
  taxYearLabeling?: 'ByStartYear' | 'ByEndYear';
}

export interface DefaultCategory {
  // Backend DTO (CategoryWithPercentageDTO) has no Id field; absent in real responses.
  id?: string;
  name: string;
  percentage: number;
}

export interface SmartSetupRequest {
  annualIncome: number;
  date: string;
  defaultCategories: DefaultCategory[];
  emergencyReserveTarget: number;
}

export interface ManageInfoRequest {
  oldPassword?: string;
  newPassword?: string;
  newEmail?: string;
}

export interface TwoFactorSetupInfo {
  isTwoFactorEnabled: boolean;
  sharedKey: string;
  otpAuthUri: string;
}

export interface EnableTwoFactorRequest {
  code: string;
}

export interface EnableTwoFactorResponse {
  twoFactorEnabled: boolean;
  recoveryCodes: string[];
}

export interface DisableTwoFactorRequest {
  password: string;
  twoFactorCode?: string;
  twoFactorRecoveryCode?: string;
}

export interface AppNotification {
  id: string;
  codeMessage: string;
  actionLabelCode: string;
  type: string;
  category: string;
  isActionRequired: boolean;
  isSticky: boolean;
  metadata: string;
}
