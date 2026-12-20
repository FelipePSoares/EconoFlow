import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import {
  CompanyInvoice,
  CompanyInvoiceRequest,
  CompanyInvoiceSummary
} from '../models/company-invoice';

@Injectable({
  providedIn: 'root'
})
export class CompanyInvoiceService {
  private http = inject(HttpClient);

  getAll(projectId: string): Observable<CompanyInvoice[]> {
    return this.http.get<CompanyInvoice[]>(this.baseUrl(projectId), {
      observe: 'body',
      responseType: 'json'
    });
  }

  getById(projectId: string, incomeId: string): Observable<CompanyInvoice> {
    return this.http.get<CompanyInvoice>(this.baseUrl(projectId) + '/' + incomeId, {
      observe: 'body',
      responseType: 'json'
    });
  }

  create(projectId: string, request: CompanyInvoiceRequest): Observable<CompanyInvoice> {
    return this.http.post<CompanyInvoice>(this.baseUrl(projectId), request, {
      observe: 'body',
      responseType: 'json'
    });
  }

  update(projectId: string, incomeId: string, request: CompanyInvoiceRequest): Observable<CompanyInvoice> {
    return this.http.put<CompanyInvoice>(this.baseUrl(projectId) + '/' + incomeId, request, {
      observe: 'body',
      responseType: 'json'
    });
  }

  remove(projectId: string, incomeId: string): Observable<boolean> {
    return this.http.delete(this.baseUrl(projectId) + '/' + incomeId, {
      observe: 'response'
    }).pipe(map(response => response.ok));
  }

  markAsPaid(projectId: string, incomeId: string): Observable<CompanyInvoice> {
    return this.http.post<CompanyInvoice>(this.baseUrl(projectId) + '/' + incomeId + '/pay', null, {
      observe: 'body',
      responseType: 'json'
    });
  }

  reversePayment(projectId: string, incomeId: string): Observable<CompanyInvoice> {
    return this.http.post<CompanyInvoice>(this.baseUrl(projectId) + '/' + incomeId + '/reverse', null, {
      observe: 'body',
      responseType: 'json'
    });
  }

  getSummary(projectId: string): Observable<CompanyInvoiceSummary> {
    return this.http.get<CompanyInvoiceSummary>(this.baseUrl(projectId) + '/summary', {
      observe: 'body',
      responseType: 'json'
    });
  }

  private baseUrl(projectId: string): string {
    return '/api/projects/' + projectId + '/CompanyInvoices';
  }
}
