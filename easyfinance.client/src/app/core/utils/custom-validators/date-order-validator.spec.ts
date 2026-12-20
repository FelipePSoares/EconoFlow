import { FormControl, FormGroup } from '@angular/forms';
import { dateBeforeValidator } from './date-order-validator';

describe('dateBeforeValidator', () => {
  function makeForm(start: Date | null, end: Date | null): FormGroup {
    const form = new FormGroup({
      invoiceDate: new FormControl(start),
      dueDate: new FormControl(end, [dateBeforeValidator('invoiceDate')])
    });
    // Cross-field validators read their sibling through the parent group, so re-run once
    // the control is attached.
    form.get('dueDate')?.updateValueAndValidity();
    return form;
  }

  it('should accept a date after the referenced date', () => {
    const form = makeForm(new Date(2026, 5, 1), new Date(2026, 5, 30));

    expect(form.get('dueDate')?.errors).toBeNull();
  });

  it('should accept a date equal to the referenced date', () => {
    const form = makeForm(new Date(2026, 5, 1), new Date(2026, 5, 1));

    expect(form.get('dueDate')?.errors).toBeNull();
  });

  it('should reject a date before the referenced date', () => {
    const form = makeForm(new Date(2026, 5, 10), new Date(2026, 5, 1));

    expect(form.get('dueDate')?.errors).toEqual({ dateBefore: true });
  });

  it('should accept an empty value', () => {
    const form = makeForm(new Date(2026, 5, 10), null);

    expect(form.get('dueDate')?.errors).toBeNull();
  });

  it('should accept when the referenced control is empty', () => {
    const form = makeForm(null, new Date(2026, 5, 1));

    expect(form.get('dueDate')?.errors).toBeNull();
  });
});
