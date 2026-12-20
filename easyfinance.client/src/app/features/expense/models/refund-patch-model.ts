import { RefundDto } from './refund-dto';
import { toDateOnlyString } from '../../../core/utils/date';

export class RefundPatchModel {
  name!: string;
  date!: string;
  amount!: number;

  static fromRefund(refund: RefundDto): RefundPatchModel {
    const model = new RefundPatchModel();
    model.name = refund.name ?? '';
    model.date = toDateOnlyString(refund.date);
    model.amount = refund.amount ?? 0;
    return model;
  }
}
