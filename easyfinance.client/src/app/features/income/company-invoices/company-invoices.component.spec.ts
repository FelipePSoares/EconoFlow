/* eslint-disable @typescript-eslint/no-explicit-any */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { CompanyInvoicesComponent } from './company-invoices.component';
import { CompanyInvoiceService } from '../../../core/services/company-invoice.service';
import { GlobalService } from '../../../core/services/global.service';
import { SnackbarComponent } from '../../../core/components/snackbar/snackbar.component';
import { ProjectOverviewRefreshService } from '../../../core/services/project-overview-refresh.service';
import { ConfirmDialogComponent } from '../../../core/components/confirm-dialog/confirm-dialog.component';
import { UserProjectDto } from '../../project/models/user-project-dto';
import { CompanyInvoiceStatus } from '../../../core/models/company-invoice';
import { CompanyInvoiceDto } from '../models/company-invoice-dto';
import { formatDate } from '../../../core/utils/date';

describe('CompanyInvoicesComponent', () => {
  let fixture: ComponentFixture<CompanyInvoicesComponent>;
  let component: CompanyInvoicesComponent;
  let companyInvoiceService: jasmine.SpyObj<CompanyInvoiceService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let snackBar: jasmine.SpyObj<SnackbarComponent>;
  let overviewRefresh: jasmine.SpyObj<ProjectOverviewRefreshService>;

  const translations = {
    CompanyInvoiceMarkAsPaid: 'Mark as paid',
    CompanyInvoiceReversePayment: 'Reverse payment',
    CompanyInvoiceOverdueDays: 'Overdue by {{count}} day(s)',
    CompanyInvoiceDueInDays: 'Due in {{count}} day(s)',
    CompanyInvoiceWaitingDays: 'Waiting {{count}} day(s)',
    CompanyInvoiceDueToday: 'Due today',
    CompanyInvoiceReverseConfirmMessage: 'Reverse the payment of "{{name}}"?',
    CompanyInvoiceDeleteConfirmMessage: 'Delete the invoice "{{name}}"?',
    FieldInvoiceDate: 'Invoice date',
    FieldDueDate: 'Due date'
  };

  function daysFromToday(days: number): Date {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function apiInvoice(overrides: Record<string, unknown> = {}) {
    return {
      id: 'invoice-1',
      name: 'Website redesign',
      amount: 1200,
      clientName: 'ACME',
      invoiceDate: '2025-06-01',
      dueDate: '2025-06-30',
      isPaid: false,
      receivedDate: null,
      status: 'Unpaid',
      ...overrides
    };
  }

  function makeDto(overrides: Partial<CompanyInvoiceDto> = {}): CompanyInvoiceDto {
    const dto = new CompanyInvoiceDto();
    dto.id = 'invoice-1';
    dto.name = 'Website redesign';
    dto.amount = 1200;
    dto.clientName = 'ACME';
    dto.invoiceDate = new Date(2025, 5, 1);
    dto.dueDate = new Date(2025, 5, 30);
    dto.isPaid = false;
    dto.receivedDate = null;
    dto.status = CompanyInvoiceStatus.Unpaid;
    Object.assign(dto, overrides);
    return dto;
  }

  function userProject(role: string): UserProjectDto {
    return { role, project: { id: 'project-1', name: 'Project One', isCompany: true } } as any;
  }

  const unpaidInvoice = () => makeDto();
  const paidInvoice = () => makeDto({
    id: 'invoice-paid',
    name: 'Logo design',
    isPaid: true,
    receivedDate: new Date(2025, 6, 1),
    status: CompanyInvoiceStatus.Paid
  });

  async function setup(invoices: Record<string, unknown>[] = [
    apiInvoice(),
    apiInvoice({
      id: 'invoice-paid',
      name: 'Logo design',
      amount: 500,
      isPaid: true,
      receivedDate: '2025-07-01',
      status: 'Paid'
    })
  ], role = 'Manager'): Promise<void> {
    companyInvoiceService = jasmine.createSpyObj<CompanyInvoiceService>('CompanyInvoiceService', [
      'getAll',
      'markAsPaid',
      'reversePayment',
      'remove'
    ]);
    companyInvoiceService.getAll.and.returnValue(of(invoices as any));
    companyInvoiceService.markAsPaid.and.returnValue(of(apiInvoice({ isPaid: true, receivedDate: '2025-07-01', status: 'Paid' }) as any));
    companyInvoiceService.reversePayment.and.returnValue(of(apiInvoice() as any));
    companyInvoiceService.remove.and.returnValue(of(true));

    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

    snackBar = jasmine.createSpyObj<SnackbarComponent>('SnackbarComponent', ['openSuccessSnackbar', 'openErrorSnackbar']);
    overviewRefresh = jasmine.createSpyObj<ProjectOverviewRefreshService>('ProjectOverviewRefreshService', ['requestRefresh']);

    await TestBed.configureTestingModule({
      imports: [CompanyInvoicesComponent],
      providers: [
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        { provide: CompanyInvoiceService, useValue: companyInvoiceService },
        { provide: MatDialog, useValue: dialog },
        { provide: SnackbarComponent, useValue: snackBar },
        { provide: ProjectOverviewRefreshService, useValue: overviewRefresh },
        {
          provide: GlobalService,
          useValue: {
            currentLanguage: 'en',
            currency: 'USD',
            currencySymbol: '$',
            groupSeparator: ',',
            decimalSeparator: '.'
          }
        },
        ...provideTranslateService()
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', translations);
    translate.use('en');

    fixture = TestBed.createComponent(CompanyInvoicesComponent);
    component = fixture.componentInstance;
    component.projectId = 'project-1';
    component.userProject = userProject(role);
    fixture.detectChanges();
  }

  function query(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  function queryAll(testId: string): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`));
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(element => element.remove());
  });

  it('should load every invoice record of the project on init, independent of any month', async () => {
    await setup();

    expect(companyInvoiceService.getAll).toHaveBeenCalledWith('project-1');
    expect(companyInvoiceService.getAll).toHaveBeenCalledTimes(1);
    expect(component.invoices.length).toBe(2);
  });

  it('should split invoices into awaiting-payment and paid views', async () => {
    await setup();

    expect(component.awaitingInvoices.map(invoice => invoice.id)).toEqual(['invoice-1']);
    expect(component.paidInvoices.map(invoice => invoice.id)).toEqual(['invoice-paid']);
    expect(component.visibleInvoices.map(invoice => invoice.id)).toEqual(['invoice-1']);

    component.selectView('paid');

    expect(component.visibleInvoices.map(invoice => invoice.id)).toEqual(['invoice-paid']);
  });

  it('should render awaiting-payment invoices by default and paid invoices in the paid view', async () => {
    await setup();

    expect(queryAll('company-invoice-row').length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Website redesign');
    expect(fixture.nativeElement.textContent).not.toContain('Logo design');

    component.selectView('paid');
    fixture.detectChanges();

    expect(queryAll('company-invoice-row').length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Logo design');
    expect(fixture.nativeElement.textContent).not.toContain('Website redesign');
  });

  it('should render client, invoice date, due date, amount and a timing label for awaiting invoices', async () => {
    await setup([apiInvoice({
      invoiceDate: formatDate(daysFromToday(-40)),
      dueDate: formatDate(daysFromToday(-5)),
      status: 'Overdue'
    })]);

    expect(query('company-invoice-client')?.textContent).toContain('ACME');
    expect(query('company-invoice-invoice-date')?.textContent).toContain('Invoice date');
    expect(query('company-invoice-due-date')?.textContent).toContain('Due date');
    expect(query('company-invoice-amount')?.textContent).toContain('1,200.00');
    expect(query('company-invoice-timing')?.textContent).toContain('Overdue by 5 day(s)');
  });

  it('should show a waiting label for an unpaid invoice without a due date', async () => {
    await setup([apiInvoice({ dueDate: null, invoiceDate: formatDate(daysFromToday(-10)) })]);

    expect(component.getTimingLabel(component.invoices[0])?.key).toBe('CompanyInvoiceWaitingDays');
    expect(query('company-invoice-timing')?.textContent).toContain('Waiting 10 day(s)');
  });

  it('should mark an unpaid invoice as paid with one action and refresh the list and consumers', async () => {
    await setup();
    const changedSpy = jasmine.createSpy('changed');
    component.changed.subscribe(changedSpy);

    component.markAsPaid(component.invoices[0]);

    expect(companyInvoiceService.markAsPaid).toHaveBeenCalledWith('project-1', 'invoice-1');
    expect(companyInvoiceService.getAll).toHaveBeenCalledTimes(2);
    expect(changedSpy).toHaveBeenCalled();
    expect(overviewRefresh.requestRefresh).toHaveBeenCalledWith('project-1');
    expect(snackBar.openSuccessSnackbar).toHaveBeenCalled();
  });

  it('should protect Mark as paid against double submits while the request is in flight', async () => {
    await setup();
    const response = new Subject<any>();
    companyInvoiceService.markAsPaid.and.returnValue(response.asObservable());
    const invoice = component.invoices[0];

    component.markAsPaid(invoice);
    component.markAsPaid(invoice);

    expect(companyInvoiceService.markAsPaid).toHaveBeenCalledTimes(1);
    expect(component.isBusy(invoice)).toBeTrue();

    response.next(apiInvoice({ isPaid: true, receivedDate: '2025-07-01', status: 'Paid' }));
    response.complete();

    expect(component.isBusy(invoice)).toBeFalse();
    expect(companyInvoiceService.getAll).toHaveBeenCalledTimes(2);
  });

  it('should render a disabled Mark as paid button while the payment request is in flight', async () => {
    await setup([apiInvoice()]);
    const response = new Subject<any>();
    companyInvoiceService.markAsPaid.and.returnValue(response.asObservable());

    component.markAsPaid(component.invoices[0]);
    fixture.detectChanges();

    const button = query('company-invoice-mark-paid-button') as HTMLButtonElement;
    expect(button).not.toBeNull();
    expect(button.disabled).toBeTrue();
  });

  it('should require explicit confirmation before reversing a payment and refresh after confirmation', async () => {
    await setup();
    component.selectView('paid');
    fixture.detectChanges();

    component.confirmReversePayment(component.paidInvoices[0]);

    expect(dialog.open).toHaveBeenCalledWith(
      ConfirmDialogComponent,
      jasmine.objectContaining({
        data: jasmine.objectContaining({
          title: 'CompanyInvoiceReversePayment',
          action: 'CompanyInvoiceReversePayment'
        })
      })
    );
    expect(companyInvoiceService.reversePayment).toHaveBeenCalledWith('project-1', 'invoice-paid');
    expect(companyInvoiceService.getAll).toHaveBeenCalledTimes(2);
    expect(overviewRefresh.requestRefresh).toHaveBeenCalledWith('project-1');
    expect(snackBar.openSuccessSnackbar).toHaveBeenCalled();
  });

  it('should not reverse a payment when the confirmation is canceled', async () => {
    await setup();
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as any);

    component.confirmReversePayment(paidInvoice());

    expect(companyInvoiceService.reversePayment).not.toHaveBeenCalled();
  });

  it('should expose edit and delete only for unpaid invoices', async () => {
    await setup();
    fixture.detectChanges();

    expect(query('company-invoice-edit-button')).not.toBeNull();
    expect(query('company-invoice-delete-button')).not.toBeNull();
    expect(query('company-invoice-reverse-button')).toBeNull();

    component.selectView('paid');
    fixture.detectChanges();

    expect(query('company-invoice-edit-button')).toBeNull();
    expect(query('company-invoice-delete-button')).toBeNull();
    expect(query('company-invoice-reverse-button')).not.toBeNull();
  });

  it('should require confirmation before deleting an unpaid invoice', async () => {
    await setup();

    component.confirmDeleteInvoice(component.invoices[0]);

    expect(dialog.open).toHaveBeenCalledWith(
      ConfirmDialogComponent,
      jasmine.objectContaining({
        data: jasmine.objectContaining({ action: 'ButtonDelete' })
      })
    );
    expect(companyInvoiceService.remove).toHaveBeenCalledWith('project-1', 'invoice-1');
    expect(companyInvoiceService.getAll).toHaveBeenCalledTimes(2);
    expect(overviewRefresh.requestRefresh).toHaveBeenCalledWith('project-1');
  });

  it('should keep viewers read-only', async () => {
    await setup(undefined, 'Viewer');

    expect(queryAll('company-invoice-row').length).toBe(1);
    expect(query('company-invoice-add-button')).toBeNull();
    expect(query('company-invoice-mark-paid-button')).toBeNull();
    expect(query('company-invoice-edit-button')).toBeNull();
    expect(query('company-invoice-delete-button')).toBeNull();

    component.selectView('paid');
    fixture.detectChanges();

    expect(query('company-invoice-reverse-button')).toBeNull();
  });

  it('should show invoice management actions to admins and managers', async () => {
    await setup(undefined, 'Admin');

    expect(query('company-invoice-add-button')).not.toBeNull();
    expect(query('company-invoice-mark-paid-button')).not.toBeNull();
    expect(query('company-invoice-edit-button')).not.toBeNull();
    expect(query('company-invoice-delete-button')).not.toBeNull();
  });

  it('should open the inline form for creating and editing an unpaid invoice only', async () => {
    await setup();

    component.startCreateInvoice();
    expect(component.isCreatingInvoice).toBeTrue();
    expect(component.editingInvoiceId).toBeNull();

    component.cancelInvoiceForm();
    expect(component.isCreatingInvoice).toBeFalse();

    component.startEditInvoice(component.invoices[0]);
    expect(component.editingInvoiceId).toBe('invoice-1');
    expect(component.isCreatingInvoice).toBeFalse();

    component.startEditInvoice(paidInvoice());
    expect(component.editingInvoiceId).toBe('invoice-1');
  });

  it('should not open invoice forms when the user cannot manage invoices', async () => {
    await setup(undefined, 'Viewer');

    component.startCreateInvoice();
    component.startEditInvoice(unpaidInvoice());

    expect(component.isCreatingInvoice).toBeFalse();
    expect(component.editingInvoiceId).toBeNull();
  });

  it('should reload and notify when an invoice form is saved', async () => {
    await setup();
    const changedSpy = jasmine.createSpy('changed');
    component.changed.subscribe(changedSpy);

    component.startCreateInvoice();
    component.onInvoiceSaved();

    expect(component.isCreatingInvoice).toBeFalse();
    expect(companyInvoiceService.getAll).toHaveBeenCalledTimes(2);
    expect(changedSpy).toHaveBeenCalled();
    expect(overviewRefresh.requestRefresh).toHaveBeenCalledWith('project-1');
  });

  it('should surface the backend business error when a payment action fails', async () => {
    await setup();
    companyInvoiceService.markAsPaid.and.returnValue(throwError(() => ({
      errors: { Invoices: ['The invoice is already paid.'] }
    })));

    component.markAsPaid(component.invoices[0]);

    expect(snackBar.openErrorSnackbar).toHaveBeenCalledWith('The invoice is already paid.');
    expect(component.isBusy(component.invoices[0])).toBeFalse();
  });

  it('should render an empty state for each view', async () => {
    await setup([]);

    expect(query('company-invoice-empty')?.textContent).toContain('CompanyInvoicesEmptyUnpaid');

    component.selectView('paid');
    fixture.detectChanges();

    expect(query('company-invoice-empty')?.textContent).toContain('CompanyInvoicesEmptyPaid');
  });

  it('should include the row element for every visible invoice', async () => {
    await setup([apiInvoice(), apiInvoice({ id: 'invoice-2', name: 'Consulting', dueDate: null })]);

    const rows = fixture.debugElement.queryAll(By.css('[data-testid="company-invoice-row"]'));
    expect(rows.length).toBe(2);
  });

  it('should map invoice statuses to translated labels and visual classes', async () => {
    await setup();

    expect(component.getStatusLabelKey(unpaidInvoice())).toBe('CompanyInvoiceStatusUnpaid');
    expect(component.getStatusLabelKey(makeDto({ status: CompanyInvoiceStatus.Overdue }))).toBe('CompanyInvoiceStatusOverdue');
    expect(component.getStatusLabelKey(paidInvoice())).toBe('CompanyInvoiceStatusPaid');

    expect(component.getStatusClass(unpaidInvoice())).toBe('text-bg-secondary');
    expect(component.getStatusClass(makeDto({ status: CompanyInvoiceStatus.Overdue }))).toBe('text-bg-danger');
    expect(component.getStatusClass(paidInvoice())).toBe('text-bg-success');

    expect(component.isOverdue(makeDto({ status: CompanyInvoiceStatus.Overdue }))).toBeTrue();
    expect(component.isOverdue(unpaidInvoice())).toBeFalse();
  });

  it('should display invoice timing using the UTC calendar day around local midnight', async () => {
    await setup();
    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(new Date('2026-08-01T00:30:00+01:00'));

      const timing = component.getTimingLabel(makeDto({
        dueDate: new Date(2026, 6, 31),
        invoiceDate: new Date(2026, 6, 1)
      }));

      expect(timing).toEqual({ key: 'CompanyInvoiceDueToday', params: { count: 0 } });
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
