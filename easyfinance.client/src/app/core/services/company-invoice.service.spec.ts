import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CompanyInvoiceService } from './company-invoice.service';
import { CompanyInvoiceRequest, CompanyInvoiceSummary } from '../models/company-invoice';

describe('CompanyInvoiceService', () => {
  let service: CompanyInvoiceService;
  let httpMock: HttpTestingController;
  const baseUrl = '/api/projects/project-1/CompanyInvoices';

  const request: CompanyInvoiceRequest = {
    name: 'Website redesign',
    amount: 1200,
    clientName: 'ACME',
    invoiceDate: '2026-06-01',
    dueDate: '2026-06-30'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CompanyInvoiceService,
        provideHttpClient(withXhr()),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(CompanyInvoiceService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should load every invoice record of the project in one request', () => {
    const response: unknown[] = [];
    let result: unknown;

    service.getAll('project-1').subscribe(value => (result = value));

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('GET');
    req.flush(response);

    expect(result).toEqual([]);
  });

  it('should load a single invoice by id', () => {
    service.getById('project-1', 'invoice-1').subscribe();

    const req = httpMock.expectOne(baseUrl + '/invoice-1');
    expect(req.request.method).toBe('GET');
    req.flush({ id: 'invoice-1' });
  });

  it('should create an unpaid invoice with only the editable fields', () => {
    service.create('project-1', request).subscribe();

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    expect(Object.keys(req.request.body as object)).toEqual(['name', 'amount', 'clientName', 'invoiceDate', 'dueDate']);
    expect((req.request.body as Record<string, unknown>)['isPaid']).toBeUndefined();
    expect((req.request.body as Record<string, unknown>)['receivedDate']).toBeUndefined();

    req.flush({ id: 'invoice-1', isPaid: false, receivedDate: null }, { status: 201, statusText: 'Created' });
  });

  it('should replace editable invoice fields with PUT', () => {
    service.update('project-1', 'invoice-1', request).subscribe();

    const req = httpMock.expectOne(baseUrl + '/invoice-1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(request);
    req.flush({ id: 'invoice-1' });
  });

  it('should delete an unpaid invoice', () => {
    let removed = false;
    service.remove('project-1', 'invoice-1').subscribe(value => (removed = value));

    const req = httpMock.expectOne(baseUrl + '/invoice-1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });

    expect(removed).toBeTrue();
  });

  it('should mark a whole invoice as paid through the dedicated pay action without a body', () => {
    service.markAsPaid('project-1', 'invoice-1').subscribe();

    const req = httpMock.expectOne(baseUrl + '/invoice-1/pay');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush({ id: 'invoice-1', isPaid: true, receivedDate: '2026-06-15', status: 'Paid' });
  });

  it('should reverse a payment through the dedicated reverse action without a body', () => {
    service.reversePayment('project-1', 'invoice-1').subscribe();

    const req = httpMock.expectOne(baseUrl + '/invoice-1/reverse');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush({ id: 'invoice-1', isPaid: false, receivedDate: null, status: 'Unpaid' });
  });

  it('should load the project invoice summary', () => {
    const summary: CompanyInvoiceSummary = {
      unpaidCount: 2,
      unpaidAmount: 1300,
      overdueCount: 1,
      overdueAmount: 300,
      paidCount: 3,
      averagePaymentDays: 14.5
    };
    let result: CompanyInvoiceSummary | undefined;

    service.getSummary('project-1').subscribe(value => (result = value));

    const req = httpMock.expectOne(baseUrl + '/summary');
    expect(req.request.method).toBe('GET');
    req.flush(summary);

    expect(result).toEqual(summary);
  });
});
