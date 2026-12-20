import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ExpenseService } from './expense.service';
import { SUPPRESS_SUCCESS_NOTIFICATION } from '../interceptor/http-request-interceptor';
import { Refund } from '../models/refund';
import { Operation } from 'fast-json-patch';

describe('ExpenseService HTTP context', () => {
  let service: ExpenseService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ExpenseService,
        provideHttpClient(withXhr()),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(ExpenseService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('remove', () => {
    it('should suppress the delete-success interceptor notification', () => {
      service.remove('proj-1', 'cat-1', 'exp-1').subscribe();

      const req = httpMock.expectOne('/api/projects/proj-1/categories/cat-1/expenses/exp-1');
      expect(req.request.method).toBe('DELETE');
      // Fails until SUPPRESS_SUCCESS_NOTIFICATION context is added to the call
      expect(req.request.context.get(SUPPRESS_SUCCESS_NOTIFICATION)).toBeTrue();

      req.flush(null, { status: 200, statusText: 'OK' });
    });
  });

  describe('removeItem', () => {
    it('should suppress the delete-success interceptor notification', () => {
      service.removeItem('proj-1', 'cat-1', 'exp-1', 'item-1').subscribe();

      const req = httpMock.expectOne(
        '/api/projects/proj-1/categories/cat-1/expenses/exp-1/expenseItems/item-1'
      );
      expect(req.request.method).toBe('DELETE');
      // Fails until SUPPRESS_SUCCESS_NOTIFICATION context is added to the call
      expect(req.request.context.get(SUPPRESS_SUCCESS_NOTIFICATION)).toBeTrue();

      req.flush(null, { status: 200, statusText: 'OK' });
    });
  });

  describe('refunds', () => {
    const refundsUrl = '/api/projects/proj-1/categories/cat-1/expenses/exp-1/refunds';

    it('should get the refunds of an expense', () => {
      const refunds: Refund[] = [
        { id: 'refund-1', name: 'Returned item', date: '2026-03-02' as unknown as Date, amount: 25 }
      ];

      service.getRefunds('proj-1', 'cat-1', 'exp-1').subscribe(result => {
        expect(result).toEqual(refunds);
      });

      const req = httpMock.expectOne(refundsUrl);
      expect(req.request.method).toBe('GET');
      req.flush(refunds);
    });

    it('should add a refund to an expense', () => {
      const refund = {
        name: 'Returned item',
        date: '2026-03-02',
        amount: 25
      } as unknown as Refund;
      const created: Refund = {
        id: 'refund-1',
        name: 'Returned item',
        date: '2026-03-02' as unknown as Date,
        amount: 25
      };

      service.addRefund('proj-1', 'cat-1', 'exp-1', refund).subscribe(result => {
        expect(result).toEqual(created);
      });

      const req = httpMock.expectOne(refundsUrl);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Returned item', date: '2026-03-02', amount: 25 });
      req.flush(created);
    });

    it('should patch a refund with JSON Patch operations', () => {
      const patch: Operation[] = [{ op: 'replace', path: '/amount', value: 15 }];
      const updated: Refund = {
        id: 'refund-1',
        name: 'Returned item',
        date: '2026-03-02' as unknown as Date,
        amount: 15
      };

      service.updateRefund('proj-1', 'cat-1', 'exp-1', 'refund-1', patch).subscribe(result => {
        expect(result).toEqual(updated);
      });

      const req = httpMock.expectOne(refundsUrl + '/refund-1');
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual(patch);
      req.flush(updated);
    });

    it('should suppress the delete-success interceptor notification when removing a refund', () => {
      service.removeRefund('proj-1', 'cat-1', 'exp-1', 'refund-1').subscribe();

      const req = httpMock.expectOne(refundsUrl + '/refund-1');
      expect(req.request.method).toBe('DELETE');
      expect(req.request.context.get(SUPPRESS_SUCCESS_NOTIFICATION)).toBeTrue();
      req.flush(null, { status: 200, statusText: 'OK' });
    });

    it('should restore a refund', () => {
      service.restoreRefund('proj-1', 'cat-1', 'exp-1', 'refund-1').subscribe();

      const req = httpMock.expectOne(refundsUrl + '/refund-1/restore');
      expect(req.request.method).toBe('PUT');
      req.flush(null, { status: 200, statusText: 'OK' });
    });
  });
});
