import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { compare } from 'fast-json-patch';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { DateAdapter } from '@angular/material/core';
import { CurrencyMaskModule } from 'ng2-currency-mask';
import { TranslateService, TranslateDirective, TranslatePipe } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ExpenseService } from '../../../core/services/expense.service';
import { ErrorMessageService } from '../../../core/services/error-message.service';
import { GlobalService } from '../../../core/services/global.service';
import { ApiErrorResponse } from '../../../core/models/error';
import { Refund } from '../../../core/models/refund';
import { formatDate, toUtcMomentDate } from '../../../core/utils/date';
import { CurrencyFormatPipe } from '../../../core/utils/pipes/currency-format.pipe';
import { ExpenseDto } from '../models/expense-dto';
import { RefundDto } from '../models/refund-dto';
import { ExpenseItemDto } from '../models/expense-item-dto';
import { RefundPatchModel } from '../models/refund-patch-model';
import {
  maxRefundAmountValidator,
  positiveAmountValidator,
  validRefundDateValidator
} from './refund-validators';

@Component({
  selector: 'app-refund',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatDatepickerModule,
    CurrencyMaskModule,
    CurrencyFormatPipe,
    TranslateDirective,
    TranslatePipe
  ],
  templateUrl: './add-refund.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './add-refund.component.css'
})
export class AddRefundComponent implements OnInit {
  private expenseService = inject(ExpenseService);
  private errorMessageService = inject(ErrorMessageService);
  private globalService = inject(GlobalService);
  private dateAdapter = inject(DateAdapter<Date>);
  private translateService = inject(TranslateService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  private editingRefund: RefundDto | null = null;
  refundForm!: FormGroup;
  isSaving = false;
  httpErrors = false;
  errors: Record<string, string[]> = {};
  currencySymbol: string;
  thousandSeparator: string;
  decimalSeparator: string;

  @Input({ required: true })
  projectId!: string;

  @Input({ required: true })
  categoryId!: string;

  @Input({ required: true })
  expenseId!: string;

  @Input()
  expense?: ExpenseDto | null;

  @Input()
  expenseItem?: ExpenseItemDto | null;

  @Input()
  refund?: RefundDto | null;

  @Input()
  inlineMode = false;

  @Output()
  saved = new EventEmitter<RefundDto>();

  @Output()
  canceled = new EventEmitter<void>();

  constructor() {
    this.currencySymbol = this.globalService.currencySymbol;
    this.thousandSeparator = this.globalService.groupSeparator;
    this.decimalSeparator = this.globalService.decimalSeparator;
  }

  ngOnInit(): void {
    this.dateAdapter.setLocale(this.globalService.currentLanguage);
    this.translateService.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => this.dateAdapter.setLocale(event.lang));

    this.editingRefund = this.refund && !this.isNewEntity(this.refund.id)
      ? structuredClone(this.refund)
      : null;

    const today = new Date();
    const initialDate = this.editingRefund?.date
      ? toUtcMomentDate(this.editingRefund.date)
      : toUtcMomentDate(new Date(today.getFullYear(), today.getMonth(), today.getDate()));

    this.refundForm = new FormGroup({
      name: new FormControl(this.editingRefund?.name ?? '', [Validators.required, Validators.maxLength(150)]),
      date: new FormControl(initialDate, [
        Validators.required,
        validRefundDateValidator(() => this.getTargetDate())
      ]),
      amount: new FormControl(this.editingRefund?.amount ?? 0, [
        Validators.required,
        positiveAmountValidator,
        maxRefundAmountValidator(() => this.getRemainingRefundable())
      ])
    });
  }

  get name() {
    return this.refundForm.get('name');
  }

  get date() {
    return this.refundForm.get('date');
  }

  get amount() {
    return this.refundForm.get('amount');
  }

  get isEditing(): boolean {
    return !!this.editingRefund;
  }

  getRemainingRefundable(): number {
    const target = this.expenseItem ?? this.expense;
    const targetAmount = Number(target?.amount ?? 0);
    const refundedAmount = target
      ? Number(
          target.refundedAmount
          ?? (target.refunds ?? []).reduce((sum, refund) => sum + Number(refund.amount || 0), 0)
        )
      : 0;
    const originalRefundAmount = this.editingRefund ? Number(this.editingRefund.amount ?? 0) : 0;
    const remaining = targetAmount - refundedAmount + originalRefundAmount;

    return Math.max(0, Math.round(remaining * 100) / 100);
  }

  getFormFieldErrors(fieldName: string): string[] {
    return this.errorMessageService.getFormFieldErrors(this.refundForm, fieldName);
  }

  async save(): Promise<void> {
    if (!this.refundForm.valid || this.isSaving || !this.expenseId) {
      return;
    }

    this.httpErrors = false;
    this.errors = {};

    const name = (this.name?.value ?? '').trim();
    const date = formatDate(this.date?.value);
    const rawAmount = this.amount?.value;
    const parsedAmount = rawAmount === '' || rawAmount === null || rawAmount === undefined
      ? 0
      : Number(rawAmount);

    this.isSaving = true;

    try {
      let savedRefund: RefundDto;

      if (this.editingRefund) {
        const currentPatchModel = RefundPatchModel.fromRefund(this.editingRefund);
        const updatedPatchModel = structuredClone(currentPatchModel);
        updatedPatchModel.name = name;
        updatedPatchModel.date = date;
        updatedPatchModel.amount = parsedAmount;
        const patch = compare(currentPatchModel, updatedPatchModel);

        if (patch.length === 0) {
          savedRefund = Object.assign(new RefundDto(), this.editingRefund);
          savedRefund.name = name;
          savedRefund.amount = parsedAmount;
        } else {
          const response = await firstValueFrom(this.expenseService.updateRefund(
            this.projectId,
            this.categoryId,
            this.expenseId,
            this.editingRefund.id,
            patch
          ));
          savedRefund = RefundDto.fromRefund(response);
        }
      } else {
        const newRefund: Refund = {
          id: '',
          name,
          date: date as unknown as Date,
          amount: parsedAmount,
          expenseItemId: this.expenseItem?.id ?? null
        };
        const response = await firstValueFrom(this.expenseService.addRefund(
          this.projectId,
          this.categoryId,
          this.expenseId,
          newRefund
        ));
        savedRefund = RefundDto.fromRefund(response);
      }

      this.handleSaved(savedRefund);
    } catch (error) {
      this.handleSaveError(this.extractApiError(error));
    } finally {
      this.isSaving = false;
      this.cdr.detectChanges();
    }
  }

  cancel(): void {
    if (this.inlineMode) {
      this.canceled.emit();
      return;
    }

    this.router.navigate([{ outlets: { modal: null } }]);
  }

  private handleSaved(refund: RefundDto): void {
    this.saved.emit(refund);

    if (!this.inlineMode) {
      this.router.navigate([{ outlets: { modal: null } }]);
    }
  }

  private extractApiError(error: unknown): ApiErrorResponse | null {
    if (typeof error !== 'object' || error === null) {
      return null;
    }

    const typedError = error as { errors?: Record<string, string[]>; error?: { errors?: Record<string, string[]> } };
    if (typedError.errors) {
      return { errors: typedError.errors };
    }

    if (typedError.error?.errors) {
      return { errors: typedError.error.errors };
    }

    return null;
  }

  private handleSaveError(error: ApiErrorResponse | null): void {
    this.httpErrors = true;

    if (!error?.errors) {
      this.errors = { general: ['GenericError'] };
      return;
    }

    this.errors = {};
    const generalErrors: string[] = [];

    Object.entries(error.errors).forEach(([key, value]) => {
      const normalizedKey = key
        .replace(/^Refund\./, '')
        .replace(/^RefundRequestDTO\./, '')
        .trim()
        .toLowerCase();
      const formControlName = ['name', 'date', 'amount']
        .find(controlName => controlName === normalizedKey) ?? null;

      if (formControlName) {
        this.errors[formControlName] = value;
        return;
      }

      generalErrors.push(...value);
    });

    if (generalErrors.length > 0) {
      this.errors['general'] = generalErrors;
    }

    if (Object.keys(this.errors).length === 0) {
      this.errors = { general: ['GenericError'] };
    }

    this.errorMessageService.setFormErrors(this.refundForm, this.errors);
  }

  private isNewEntity(id: string | undefined): boolean {
    return !!id && id.startsWith('new-');
  }

  private getTargetDate(): Date | null {
    return this.expense?.date ?? null;
  }
}
