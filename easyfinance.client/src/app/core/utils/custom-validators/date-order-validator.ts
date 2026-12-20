import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { Moment } from 'moment';
import { toLocalDate } from '../date';

function toComparableDate(value: unknown): Date | null {
  if (value instanceof Date || typeof value === 'string') {
    const normalized = toLocalDate(value);
    return isNaN(normalized.getTime()) ? null : normalized;
  }

  if (value && typeof value === 'object' && typeof (value as Moment).year === 'function') {
    const normalized = toLocalDate(value as Moment);
    return isNaN(normalized.getTime()) ? null : normalized;
  }

  return null;
}

/** Rejects a date that falls before the date held by another control on the same form. */
export function dateBeforeValidator(otherControlName: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = toComparableDate(control.value);
    const otherValue = toComparableDate(control.parent?.get(otherControlName)?.value);

    if (!value || !otherValue) {
      return null;
    }

    return value.getTime() < otherValue.getTime() ? { dateBefore: true } : null;
  };
}
