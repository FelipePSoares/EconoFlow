import { Attachment } from "./attachment";
import { Refund } from "./refund";

export class ExpenseItem {
  id!: string;
  name!: string;
  date!: Date;
  amount!: number;
  isDeductible!: boolean;
  attachments!: Attachment[];
  temporaryAttachmentIds!: string[];
  items!: ExpenseItem[];
  refunds?: Refund[];
  refundedAmount?: number;
  netAmount?: number;
}
