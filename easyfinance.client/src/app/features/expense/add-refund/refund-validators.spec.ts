import { FormControl } from '@angular/forms';
import moment from 'moment';
import {
  maxRefundAmountValidator,
  positiveAmountValidator,
  validRefundDateValidator
} from './refund-validators';

describe('refund validators', () => {
  describe('positiveAmountValidator', () => {
    it('accepts a positive amount', () => {
      expect(positiveAmountValidator(new FormControl(0.01))).toBeNull();
    });

    it('rejects zero and negative amounts', () => {
      expect(positiveAmountValidator(new FormControl(0))).toEqual({ min: { min: 0 } });
      expect(positiveAmountValidator(new FormControl(-5))).toEqual({ min: { min: 0 } });
    });

    it('ignores an empty value', () => {
      expect(positiveAmountValidator(new FormControl(null))).toBeNull();
      expect(positiveAmountValidator(new FormControl(''))).toBeNull();
    });
  });

  describe('maxRefundAmountValidator', () => {
    const validator = maxRefundAmountValidator(() => 50);

    it('accepts an amount equal to or lower than the remaining refundable amount', () => {
      expect(validator(new FormControl(50))).toBeNull();
      expect(validator(new FormControl(25))).toBeNull();
    });

    it('rejects an amount above the remaining refundable amount', () => {
      expect(validator(new FormControl(50.01))).toEqual({ refundExceedsRemaining: { max: 50 } });
    });

    it('ignores an empty value', () => {
      expect(validator(new FormControl(null))).toBeNull();
    });
  });

  describe('validRefundDateValidator', () => {
    const today = new Date(2026, 2, 15);
    const expenseDate = new Date(2026, 2, 10);
    const validator = validRefundDateValidator(() => expenseDate, () => today);

    it('accepts a date between the expense date and today', () => {
      expect(validator(new FormControl(new Date(2026, 2, 12)))).toBeNull();
      expect(validator(new FormControl(moment(new Date(2026, 2, 12))))).toBeNull();
    });

    it('accepts the expense date and today as boundaries', () => {
      expect(validator(new FormControl(expenseDate))).toBeNull();
      expect(validator(new FormControl(today))).toBeNull();
    });

    it('rejects a future date', () => {
      expect(validator(new FormControl(new Date(2026, 2, 16)))).toEqual({ refundDateInFuture: true });
    });

    it('rejects a date before the expense date', () => {
      expect(validator(new FormControl(new Date(2026, 2, 9)))).toEqual({ refundDateBeforeExpense: true });
    });

    it('ignores an empty date', () => {
      expect(validator(new FormControl(null))).toBeNull();
    });
  });
});
