import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { DateAdapter } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { CurrencyMaskModule } from 'ng2-currency-mask';
import { TranslateDirective, TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ApiErrorResponse } from '../../../core/models/error';
import { CompanyInvoiceRequest } from '../../../core/models/company-invoice';
import { CompanyInvoiceService } from '../../../core/services/company-invoice.service';
import { ErrorMessageService } from '../../../core/services/error-message.service';
import { GlobalService } from '../../../core/services/global.service';
import { dateBeforeValidator } from '../../../core/utils/custom-validators/date-order-validator';
import { maxDateValidator } from '../../../core/utils/custom-validators/min-date-validator';
import { formatDate, toUtcMomentDate } from '../../../core/utils/date';
import { CompanyInvoiceDto } from '../models/company-invoice-dto';
import { getUtcCalendarDate } from '../models/company-invoice-timing';

@Component({
  selector: 'app-company-invoice-form',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    CurrencyMaskModule,
    TranslateDirective,
    TranslatePipe
  ],
  templateUrl: './company-invoice-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './company-invoice-form.component.css'
})
export class CompanyInvoiceFormComponent implements OnInit {
  private companyInvoiceService = inject(CompanyInvoiceService);
  private errorMessageService = inject(ErrorMessageService);
  private globalService = inject(GlobalService);
  private dateAdapter = inject(DateAdapter<Date>);
  private translateService = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  private editingInvoice: CompanyInvoiceDto | null = null;

  invoiceForm!: FormGroup;
  isSaving = false;
  httpErrors = false;
  errors: Record<string, string[]> = {};
  currencySymbol: string;
  thousandSeparator: string;
  decimalSeparator: string;

  @Input({ required: true })
  projectId!: string;

  @Input()
  invoice?: CompanyInvoiceDto | null;

  @Output()
  saved = new EventEmitter<CompanyInvoiceDto>();

  @Output()
  canceled = new EventEmitter<void>();

  constructor() {
    this.thousandSeparator = this.globalService.groupSeparator;
    this.decimalSeparator = this.globalService.decimalSeparator;
    this.currencySymbol = this.globalService.currencySymbol;
  }

  ngOnInit(): void {
    this.dateAdapter.setLocale(this.globalService.currentLanguage);
    this.translateService.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => this.dateAdapter.setLocale(event.lang));

    this.editingInvoice = this.invoice ? structuredClone(this.invoice) : null;

    const today = getUtcCalendarDate();
    const initialInvoiceDate = toUtcMomentDate(this.editingInvoice?.invoiceDate ?? today);
    const initialDueDate = this.editingInvoice?.dueDate ? toUtcMomentDate(this.editingInvoice.dueDate) : null;

    this.invoiceForm = new FormGroup({
      name: new FormControl(this.editingInvoice?.name ?? '', [Validators.required, Validators.maxLength(150)]),
      clientName: new FormControl(this.editingInvoice?.clientName ?? '', [Validators.maxLength(150)]),
      amount: new FormControl(this.editingInvoice?.amount ?? 0, [Validators.required, Validators.min(0)]),
      invoiceDate: new FormControl(initialInvoiceDate, [Validators.required, maxDateValidator(today)]),
      dueDate: new FormControl(initialDueDate, [dateBeforeValidator('invoiceDate')])
    });

    this.dueDate?.updateValueAndValidity({ emitEvent: false });
    this.invoiceDate?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.dueDate?.updateValueAndValidity({ emitEvent: false }));
  }

  get isEditing(): boolean {
    return !!this.editingInvoice;
  }

  saveInvoice(): void {
    if (!this.invoiceForm.valid || this.isSaving) {
      return;
    }

    this.httpErrors = false;
    this.errors = {};

    const request: CompanyInvoiceRequest = {
      name: this.normalizeText(this.name?.value),
      amount: this.parseAmount(this.amount?.value),
      clientName: this.normalizeOptionalText(this.clientName?.value),
      invoiceDate: formatDate(this.invoiceDate?.value),
      dueDate: this.dueDate?.value ? formatDate(this.dueDate.value) : null
    };

    this.isSaving = true;

    const request$ = this.editingInvoice
      ? this.companyInvoiceService.update(this.projectId, this.editingInvoice.id, request)
      : this.companyInvoiceService.create(this.projectId, request);

    request$.subscribe({
      next: response => {
        this.isSaving = false;
        this.saved.emit(CompanyInvoiceDto.fromCompanyInvoice(response));
      },
      error: (response: ApiErrorResponse) => {
        this.isSaving = false;
        this.httpErrors = true;
        this.errors = response?.errors ?? { general: ['GenericError'] };
        this.errorMessageService.setFormErrors(this.invoiceForm, this.errors);
      }
    });
  }

  getFormFieldErrors(fieldName: string): string[] {
    return this.errorMessageService.getFormFieldErrors(this.invoiceForm, fieldName);
  }

  getGeneralErrors(): string[] {
    if (!this.httpErrors || !this.errors) {
      return [];
    }

    const controlNames = new Set(Object.keys(this.invoiceForm.controls).map(name => name.toLowerCase()));

    return Object.entries(this.errors)
      .filter(([key]) => !controlNames.has(key.toLowerCase()))
      .flatMap(([, messages]) => messages ?? []);
  }

  cancel(): void {
    this.canceled.emit();
  }

  get name() {
    return this.invoiceForm.get('name');
  }

  get clientName() {
    return this.invoiceForm.get('clientName');
  }

  get amount() {
    return this.invoiceForm.get('amount');
  }

  get invoiceDate() {
    return this.invoiceForm.get('invoiceDate');
  }

  get dueDate() {
    return this.invoiceForm.get('dueDate');
  }

  private normalizeText(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  private normalizeOptionalText(value: unknown): string | null {
    const normalized = this.normalizeText(value);
    return normalized.length > 0 ? normalized : null;
  }

  private parseAmount(value: unknown): number {
    if (value === '' || value === null || value === undefined) {
      return 0;
    }

    return Number(value);
  }
}
