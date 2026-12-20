import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { TranslateDirective, TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmDialogComponent } from '../../../core/components/confirm-dialog/confirm-dialog.component';
import { SnackbarComponent } from '../../../core/components/snackbar/snackbar.component';
import { Role } from '../../../core/enums/Role';
import { CompanyInvoice, CompanyInvoiceStatus } from '../../../core/models/company-invoice';
import { ApiErrorResponse } from '../../../core/models/error';
import { CompanyInvoiceService } from '../../../core/services/company-invoice.service';
import { GlobalService } from '../../../core/services/global.service';
import { ProjectOverviewRefreshService } from '../../../core/services/project-overview-refresh.service';
import { getFirstApiError } from '../../../core/utils/api-errors';
import { CurrencyFormatPipe } from '../../../core/utils/pipes/currency-format.pipe';
import { UserProjectDto } from '../../project/models/user-project-dto';
import { CompanyInvoiceFormComponent } from '../company-invoice-form/company-invoice-form.component';
import { CompanyInvoiceDto } from '../models/company-invoice-dto';
import { CompanyInvoiceTiming, getCompanyInvoiceTiming } from '../models/company-invoice-timing';

export type CompanyInvoiceView = 'unpaid' | 'paid';

@Component({
  selector: 'app-company-invoices',
  imports: [
    CommonModule,
    MatCardModule,
    CurrencyFormatPipe,
    CompanyInvoiceFormComponent,
    TranslateDirective,
    TranslatePipe
  ],
  templateUrl: './company-invoices.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './company-invoices.component.css'
})
export class CompanyInvoicesComponent implements OnInit {
  private companyInvoiceService = inject(CompanyInvoiceService);
  private dialog = inject(MatDialog);
  private snackBar = inject(SnackbarComponent);
  private translateService = inject(TranslateService);
  private overviewRefresh = inject(ProjectOverviewRefreshService);
  private globalService = inject(GlobalService);
  private destroyRef = inject(DestroyRef);

  @Input({ required: true })
  projectId!: string;

  @Input()
  userProject?: UserProjectDto;

  @Output()
  changed = new EventEmitter<void>();

  invoices: CompanyInvoiceDto[] = [];
  selectedView: CompanyInvoiceView = 'unpaid';
  isCreatingInvoice = false;
  editingInvoiceId: string | null = null;
  currentLanguage = this.globalService.currentLanguage;

  private readonly busyInvoiceIds = new Set<string>();

  ngOnInit(): void {
    this.translateService.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {
        this.currentLanguage = event.lang;
      });

    this.loadInvoices();
  }

  get awaitingInvoices(): CompanyInvoiceDto[] {
    return this.invoices.filter(invoice => !invoice.isPaid);
  }

  get paidInvoices(): CompanyInvoiceDto[] {
    return this.invoices.filter(invoice => invoice.isPaid);
  }

  get visibleInvoices(): CompanyInvoiceDto[] {
    return this.selectedView === 'paid' ? this.paidInvoices : this.awaitingInvoices;
  }

  loadInvoices(): void {
    this.companyInvoiceService.getAll(this.projectId).subscribe({
      next: invoices => {
        this.invoices = CompanyInvoiceDto.fromCompanyInvoices(invoices);
      },
      error: (error: ApiErrorResponse) => {
        this.invoices = [];
        this.showError(error);
      }
    });
  }

  selectView(view: CompanyInvoiceView): void {
    this.selectedView = view;
    this.cancelInvoiceForm();
  }

  canManage(): boolean {
    return this.userProject?.role === Role.Admin || this.userProject?.role === Role.Manager;
  }

  isBusy(invoice: CompanyInvoiceDto): boolean {
    return this.busyInvoiceIds.has(invoice.id);
  }

  isEditingInvoice(invoice: CompanyInvoiceDto): boolean {
    return this.editingInvoiceId === invoice.id;
  }

  startCreateInvoice(): void {
    if (!this.canManage()) {
      return;
    }

    this.editingInvoiceId = null;
    this.isCreatingInvoice = true;
    this.selectedView = 'unpaid';
  }

  startEditInvoice(invoice: CompanyInvoiceDto): void {
    if (!this.canManage() || invoice.isPaid) {
      return;
    }

    this.isCreatingInvoice = false;
    this.editingInvoiceId = invoice.id;
  }

  cancelInvoiceForm(): void {
    this.isCreatingInvoice = false;
    this.editingInvoiceId = null;
  }

  onInvoiceSaved(): void {
    const wasEditing = this.editingInvoiceId !== null;
    this.cancelInvoiceForm();
    this.loadInvoices();
    this.notifyChanged();

    if (wasEditing) {
      this.snackBar.openSuccessSnackbar(this.translateService.instant('CompanyInvoiceSaved'));
    }
  }

  markAsPaid(invoice: CompanyInvoiceDto): void {
    if (!this.canManage() || invoice.isPaid || this.busyInvoiceIds.has(invoice.id)) {
      return;
    }

    this.busyInvoiceIds.add(invoice.id);
    this.companyInvoiceService.markAsPaid(this.projectId, invoice.id).subscribe({
      next: updated => {
        this.busyInvoiceIds.delete(invoice.id);
        this.replaceInvoice(updated);
        this.loadInvoices();
        this.notifyChanged();
        this.snackBar.openSuccessSnackbar(this.translateService.instant('CompanyInvoiceMarkedAsPaid'));
      },
      error: (error: ApiErrorResponse) => {
        this.busyInvoiceIds.delete(invoice.id);
        this.showError(error);
      }
    });
  }

  confirmReversePayment(invoice: CompanyInvoiceDto): void {
    if (!this.canManage() || !invoice.isPaid || this.busyInvoiceIds.has(invoice.id)) {
      return;
    }

    const message = this.translateService.instant('CompanyInvoiceReverseConfirmMessage', { name: invoice.name });
    this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'CompanyInvoiceReversePayment',
        message,
        action: 'CompanyInvoiceReversePayment'
      }
    }).afterClosed().subscribe(result => {
      if (result === true) {
        this.reversePayment(invoice);
      }
    });
  }

  confirmDeleteInvoice(invoice: CompanyInvoiceDto): void {
    if (!this.canManage() || invoice.isPaid || this.busyInvoiceIds.has(invoice.id)) {
      return;
    }

    const message = this.translateService.instant('CompanyInvoiceDeleteConfirmMessage', { name: invoice.name });
    this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'CompanyInvoiceDeleteTitle',
        message,
        action: 'ButtonDelete'
      }
    }).afterClosed().subscribe(result => {
      if (result === true) {
        this.deleteInvoice(invoice);
      }
    });
  }

  getTimingLabel(invoice: CompanyInvoiceDto): CompanyInvoiceTiming | null {
    return getCompanyInvoiceTiming(invoice, new Date());
  }

  getStatusLabelKey(invoice: CompanyInvoiceDto): string {
    switch (invoice.status) {
      case CompanyInvoiceStatus.Paid:
        return 'CompanyInvoiceStatusPaid';
      case CompanyInvoiceStatus.Overdue:
        return 'CompanyInvoiceStatusOverdue';
      default:
        return 'CompanyInvoiceStatusUnpaid';
    }
  }

  getStatusClass(invoice: CompanyInvoiceDto): string {
    switch (invoice.status) {
      case CompanyInvoiceStatus.Paid:
        return 'text-bg-success';
      case CompanyInvoiceStatus.Overdue:
        return 'text-bg-danger';
      default:
        return 'text-bg-secondary';
    }
  }

  isOverdue(invoice: CompanyInvoiceDto): boolean {
    return invoice.status === CompanyInvoiceStatus.Overdue;
  }

  private reversePayment(invoice: CompanyInvoiceDto): void {
    if (this.busyInvoiceIds.has(invoice.id)) {
      return;
    }

    this.busyInvoiceIds.add(invoice.id);
    this.companyInvoiceService.reversePayment(this.projectId, invoice.id).subscribe({
      next: updated => {
        this.busyInvoiceIds.delete(invoice.id);
        this.replaceInvoice(updated);
        this.loadInvoices();
        this.notifyChanged();
        this.snackBar.openSuccessSnackbar(this.translateService.instant('CompanyInvoicePaymentReversed'));
      },
      error: (error: ApiErrorResponse) => {
        this.busyInvoiceIds.delete(invoice.id);
        this.showError(error);
      }
    });
  }

  private deleteInvoice(invoice: CompanyInvoiceDto): void {
    if (this.busyInvoiceIds.has(invoice.id)) {
      return;
    }

    this.busyInvoiceIds.add(invoice.id);
    this.companyInvoiceService.remove(this.projectId, invoice.id).subscribe({
      next: () => {
        this.busyInvoiceIds.delete(invoice.id);
        this.invoices = this.invoices.filter(current => current.id !== invoice.id);
        this.loadInvoices();
        this.notifyChanged();
        this.snackBar.openSuccessSnackbar(this.translateService.instant('CompanyInvoiceDeleted'));
      },
      error: (error: ApiErrorResponse) => {
        this.busyInvoiceIds.delete(invoice.id);
        this.showError(error);
      }
    });
  }

  private replaceInvoice(updated: CompanyInvoice): void {
    const dto = CompanyInvoiceDto.fromCompanyInvoice(updated);
    this.invoices = this.invoices.map(invoice => invoice.id === dto.id ? dto : invoice);
  }

  private notifyChanged(): void {
    this.changed.emit();
    this.overviewRefresh.requestRefresh(this.projectId);
  }

  private showError(error: ApiErrorResponse): void {
    const message = getFirstApiError(error) ?? 'GenericError';
    this.snackBar.openErrorSnackbar(this.translateService.instant(message));
  }
}
