import { Refund } from '../../../core/models/refund';
import { toLocalDate } from '../../../core/utils/date';

export class RefundDto {
  id!: string;
  name!: string;
  date!: Date;
  amount!: number;
  expenseItemId?: string | null = null;

  static fromRefund(refund: Refund): RefundDto {
    const dto = new RefundDto();
    dto.id = refund.id;
    dto.name = refund.name;
    dto.date = toLocalDate(refund.date);
    dto.amount = refund.amount;
    dto.expenseItemId = refund.expenseItemId ?? null;
    return dto;
  }

  static fromRefunds(refunds: Refund[]): RefundDto[] {
    return (refunds ?? []).map(refund => RefundDto.fromRefund(refund));
  }
}
