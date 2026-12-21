import { Refund } from '../../../core/models/refund';
import { RefundDto } from './refund-dto';
import { RefundPatchModel } from './refund-patch-model';

describe('RefundDto', () => {
  it('maps a refund and normalizes its date', () => {
    const refund: Refund = {
      id: 'refund-1',
      name: 'Returned item',
      date: '2026-03-05' as unknown as Date,
      amount: 12.5,
      expenseItemId: 'item-1'
    };

    const dto = RefundDto.fromRefund(refund);

    expect(dto.id).toBe('refund-1');
    expect(dto.name).toBe('Returned item');
    expect(dto.date).toEqual(new Date(2026, 2, 5));
    expect(dto.amount).toBe(12.5);
    expect(dto.expenseItemId).toBe('item-1');
  });

  it('maps a list of refunds', () => {
    const refunds = RefundDto.fromRefunds([
      { id: 'refund-1', name: 'First', date: new Date('2026-03-05'), amount: 10 },
      { id: 'refund-2', name: 'Second', date: new Date('2026-03-06'), amount: 5 }
    ]);

    expect(refunds.map(refund => refund.id)).toEqual(['refund-1', 'refund-2']);
  });

  it('builds a patch model with a date-only string', () => {
    const dto = new RefundDto();
    dto.id = 'refund-1';
    dto.name = 'Returned item';
    dto.date = new Date(2026, 2, 5);
    dto.amount = 12.5;

    expect(RefundPatchModel.fromRefund(dto)).toEqual(jasmine.objectContaining({
      name: 'Returned item',
      date: '2026-03-05',
      amount: 12.5
    }));
  });
});
