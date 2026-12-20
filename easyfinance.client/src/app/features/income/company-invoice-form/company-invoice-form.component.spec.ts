/* eslint-disable @typescript-eslint/no-explicit-any */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { CompanyInvoiceFormComponent } from './company-invoice-form.component';
import { CompanyInvoiceService } from '../../../core/services/company-invoice.service';
import { GlobalService } from '../../../core/services/global.service';
import { CompanyInvoiceStatus } from '../../../core/models/company-invoice';
import { CompanyInvoiceDto } from '../models/company-invoice-dto';
import { formatDate } from '../../../core/utils/date';

describe('CompanyInvoiceFormComponent', () => {
  let fixture: ComponentFixture<CompanyInvoiceFormComponent>;
  let component: CompanyInvoiceFormComponent;
  let companyInvoiceService: jasmine.SpyObj<CompanyInvoiceService>;

  const invoiceDate = new Date(2025, 5, 1);
  const dueDate = new Date(2025, 5, 30);

  function makeDto(overrides: Partial<CompanyInvoiceDto> = {}): CompanyInvoiceDto {
    const dto = new CompanyInvoiceDto();
    dto.id = 'invoice-1';
    dto.name = 'Website redesign';
    dto.amount = 1200;
    dto.clientName = 'ACME';
    dto.invoiceDate = invoiceDate;
    dto.dueDate = dueDate;
    dto.isPaid = false;
    dto.status = CompanyInvoiceStatus.Unpaid;
    Object.assign(dto, overrides);
    return dto;
  }

  function makeApiResponse(overrides: Record<string, unknown> = {}) {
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
    } as any;
  }

  async function setup(invoice?: CompanyInvoiceDto): Promise<void> {
    companyInvoiceService = jasmine.createSpyObj<CompanyInvoiceService>('CompanyInvoiceService', ['create', 'update']);
    companyInvoiceService.create.and.returnValue(of(makeApiResponse()));
    companyInvoiceService.update.and.returnValue(of(makeApiResponse()));

    await TestBed.configureTestingModule({
      imports: [CompanyInvoiceFormComponent],
      providers: [
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        { provide: CompanyInvoiceService, useValue: companyInvoiceService },
        {
          provide: GlobalService,
          useValue: {
            currentLanguage: 'en',
            currencySymbol: '$',
            groupSeparator: ',',
            decimalSeparator: '.'
          }
        },
        ...provideTranslateService()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CompanyInvoiceFormComponent);
    component = fixture.componentInstance;
    component.projectId = 'project-1';
    component.invoice = invoice ?? null;
    fixture.detectChanges();
  }

  it('should only expose editable invoice fields, never a received date or paid flag', async () => {
    await setup();

    expect(Object.keys(component.invoiceForm.controls)).toEqual([
      'name',
      'clientName',
      'amount',
      'invoiceDate',
      'dueDate'
    ]);
    expect(component.invoiceForm.contains('receivedDate')).toBeFalse();
    expect(component.invoiceForm.contains('isPaid')).toBeFalse();
    expect(component.invoiceForm.contains('status')).toBeFalse();
    expect(component.invoiceForm.get('clientName')?.value).toBe('');
    expect(component.invoiceForm.get('dueDate')?.value).toBeNull();
  });

  it('should initialize the form from the invoice being edited', async () => {
    await setup(makeDto());
    fixture.detectChanges();

    expect(component.isEditing).toBeTrue();
    expect(component.invoiceForm.get('name')?.value).toBe('Website redesign');
    expect(component.invoiceForm.get('clientName')?.value).toBe('ACME');
    expect(component.invoiceForm.get('amount')?.value).toBe(1200);
    expect(formatDate(component.invoiceForm.get('invoiceDate')?.value)).toBe('2025-06-01');
    expect(formatDate(component.invoiceForm.get('dueDate')?.value)).toBe('2025-06-30');
  });

  it('should create an unpaid invoice with the editable fields only', async () => {
    await setup();
    const saved: CompanyInvoiceDto[] = [];
    component.saved.subscribe(value => saved.push(value));

    component.invoiceForm.patchValue({
      name: 'Website redesign',
      clientName: 'ACME',
      amount: 1200,
      invoiceDate,
      dueDate
    });
    component.saveInvoice();

    expect(companyInvoiceService.create).toHaveBeenCalledWith('project-1', {
      name: 'Website redesign',
      amount: 1200,
      clientName: 'ACME',
      invoiceDate: '2025-06-01',
      dueDate: '2025-06-30'
    });
    expect(companyInvoiceService.update).not.toHaveBeenCalled();
    expect(saved.length).toBe(1);
    expect(saved[0].id).toBe('invoice-1');
    expect(saved[0].isPaid).toBeFalse();
    expect(saved[0].receivedDate).toBeNull();
  });

  it('should send null for an empty optional client and due date', async () => {
    await setup();

    component.invoiceForm.patchValue({
      name: 'Consulting',
      clientName: '   ',
      amount: 300,
      invoiceDate,
      dueDate: null
    });
    component.saveInvoice();

    expect(companyInvoiceService.create).toHaveBeenCalledWith('project-1', {
      name: 'Consulting',
      amount: 300,
      clientName: null,
      invoiceDate: '2025-06-01',
      dueDate: null
    });
  });

  it('should update an existing unpaid invoice through PUT', async () => {
    await setup(makeDto());

    component.invoiceForm.patchValue({
      name: 'Website redesign v2',
      clientName: 'ACME',
      amount: 1500,
      invoiceDate,
      dueDate
    });
    component.saveInvoice();

    expect(companyInvoiceService.update).toHaveBeenCalledWith('project-1', 'invoice-1', {
      name: 'Website redesign v2',
      amount: 1500,
      clientName: 'ACME',
      invoiceDate: '2025-06-01',
      dueDate: '2025-06-30'
    });
    expect(companyInvoiceService.create).not.toHaveBeenCalled();
  });

  it('should reject a due date before the invoice date', async () => {
    await setup();

    component.invoiceForm.patchValue({
      name: 'Website redesign',
      amount: 1200,
      invoiceDate: new Date(2025, 5, 10),
      dueDate: new Date(2025, 5, 1)
    });

    expect(component.invoiceForm.invalid).toBeTrue();
    expect(component.invoiceForm.get('dueDate')?.errors?.['dateBefore']).toBeTruthy();
    expect(component.getFormFieldErrors('dueDate')).toContain('DueDateBeforeInvoiceDate');

    component.saveInvoice();
    expect(companyInvoiceService.create).not.toHaveBeenCalled();
  });

  it('should reject an invoice date in the future', async () => {
    await setup();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    component.invoiceForm.patchValue({
      name: 'Website redesign',
      amount: 1200,
      invoiceDate: tomorrow,
      dueDate: null
    });

    expect(component.invoiceForm.invalid).toBeTrue();
    expect(component.invoiceForm.get('invoiceDate')?.errors?.['maxDate']).toBeTruthy();
    expect(component.getFormFieldErrors('invoiceDate')).toContain('DateCantBeInFuture');

    component.saveInvoice();
    expect(companyInvoiceService.create).not.toHaveBeenCalled();
  });

  it('should not save twice while a create request is in flight', async () => {
    await setup();
    const response = new Subject<any>();
    companyInvoiceService.create.and.returnValue(response.asObservable());

    component.invoiceForm.patchValue({
      name: 'Website redesign',
      clientName: 'ACME',
      amount: 1200,
      invoiceDate,
      dueDate
    });
    component.saveInvoice();
    component.saveInvoice();

    expect(companyInvoiceService.create).toHaveBeenCalledTimes(1);
    expect(component.isSaving).toBeTrue();

    response.next(makeApiResponse());
    response.complete();

    expect(component.isSaving).toBeFalse();
  });

  it('should expose backend business errors without losing them', async () => {
    await setup();
    companyInvoiceService.create.and.returnValue(throwError(() => ({
      errors: { general: ['Invoice date cannot be in the future.'] }
    })));

    component.invoiceForm.patchValue({
      name: 'Website redesign',
      clientName: 'ACME',
      amount: 1200,
      invoiceDate,
      dueDate
    });
    component.saveInvoice();
    fixture.detectChanges();

    expect(component.isSaving).toBeFalse();
    expect(component.httpErrors).toBeTrue();
    expect(component.getGeneralErrors()).toContain('Invoice date cannot be in the future.');
    expect(fixture.nativeElement.querySelector('[data-testid="company-invoice-form-general-errors"]')).not.toBeNull();
  });

  it('should emit canceled', async () => {
    await setup();
    let canceled = false;
    component.canceled.subscribe(() => (canceled = true));

    component.cancel();

    expect(canceled).toBeTrue();
  });
});
