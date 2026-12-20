import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import moment from 'moment';
import { toLocalDate } from '../../../core/utils/date';

export function positiveAmountValidator(control: AbstractControl): ValidationErrors | null {
  const rawValue = control.value;
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return null;
  }

  const amount = Number(rawValue);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { min: { min: 0 } };
  }

  return null;
}

export function maxRefundAmountValidator(getMaximum: () => number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const rawValue = control.value;
    if (rawValue === null || rawValue === undefined || rawValue === '') {
      return null;
    }

    const amount = Number(rawValue);
    const maximum = Number(getMaximum());
    if (!Number.isFinite(amount) || !Number.isFinite(maximum)) {
      return null;
    }

    return amount > maximum ? { refundExceedsRemaining: { max: maximum } } : null;
  };
}

export function validRefundDateValidator(
  getExpenseDate: () => Date | string | null | undefined,
  getToday: () => Date = () => new Date()
): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) {
      return null;
    }

    const date = toLocalDate(control.value);
    if (isNaN(date.getTime())) {
      return null;
    }

    const normalizedDate = moment.utc({
      year: date.getFullYear(),
      month: date.getMonth(),
      date: date.getDate()
    });

    const today = getToday();
    const normalizedToday = moment.utc({
      year: today.getFullYear(),
      month: today.getMonth(),
      date: today.getDate()
    });

    if (normalizedDate.isAfter(normalizedToday, 'day')) {
      return { refundDateInFuture: true };
    }

    const expenseDateValue = getExpenseDate();
    if (expenseDateValue) {
      const expenseDate = toLocalDate(expenseDateValue);
      if (!isNaN(expenseDate.getTime())) {
        const normalizedExpenseDate = moment.utc({
          year: expenseDate.getFullYear(),
          month: expenseDate.getMonth(),
          date: expenseDate.getDate()
        });

        if (normalizedDate.isBefore(normalizedExpenseDate, 'day')) {
          return { refundDateBeforeExpense: true };
        }
      }
    }

    return null;
  };
}
