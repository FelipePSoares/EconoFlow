import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { CompanySummaryCardComponent } from './company-summary-card.component';
import { GlobalService } from '../../../../core/services/global.service';
import { CompanyInvoiceSummary } from '../../../../core/models/company-invoice';

describe('CompanySummaryCardComponent', () => {
  let fixture: ComponentFixture<CompanySummaryCardComponent>;
  let component: CompanySummaryCardComponent;

  const translations = {
    CompanyInvoicesSummaryTitle: 'Company invoices',
    CompanyOutstandingNotIncome: 'Outstanding invoices are not counted as income until paid.',
    CompanyOutstanding: 'Outstanding',
    CompanyOutstandingCount: '{{count}} awaiting payment',
    CompanyOverdue: 'Overdue',
    CompanyOverdueCount: '{{count}} overdue',
    CompanyAveragePaymentDays: 'Average time to get paid',
    CompanyAveragePaymentDaysValue: '{{days}} days',
    CompanyAveragePaymentDaysSample: 'Based on {{count}} paid invoices',
    CompanyAveragePaymentDaysNoHistory: 'No paid invoices yet'
  };

  function makeSummary(overrides: Partial<CompanyInvoiceSummary> = {}): CompanyInvoiceSummary {
    return {
      unpaidCount: 2,
      unpaidAmount: 1300,
      overdueCount: 1,
      overdueAmount: 300,
      paidCount: 3,
      averagePaymentDays: 14.5,
      ...overrides
    };
  }

  async function setup(summary: CompanyInvoiceSummary): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [CompanySummaryCardComponent],
      providers: [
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

    fixture = TestBed.createComponent(CompanySummaryCardComponent);
    component = fixture.componentInstance;
    component.summary = summary;
    fixture.detectChanges();
  }

  function query(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  it('should show outstanding and overdue totals with their invoice counts', async () => {
    await setup(makeSummary());

    const outstanding = query('company-summary-outstanding');
    const overdue = query('company-summary-overdue');

    expect(outstanding?.textContent).toContain('Outstanding');
    expect(outstanding?.textContent).toContain('1,300.00');
    expect(outstanding?.textContent).toContain('2 awaiting payment');
    expect(overdue?.textContent).toContain('Overdue');
    expect(overdue?.textContent).toContain('300.00');
    expect(overdue?.textContent).toContain('1 overdue');
  });

  it('should state that outstanding invoices are not income', async () => {
    await setup(makeSummary());

    const section = query('company-summary');
    expect(section?.textContent).toContain('Outstanding invoices are not counted as income until paid.');
    expect(section?.textContent).toContain('Company invoices');
  });

  it('should show the average payment days formatted to one decimal with the paid sample count', async () => {
    await setup(makeSummary({ averagePaymentDays: 14.46, paidCount: 7 }));

    const average = query('company-summary-average');
    expect(average?.textContent).toContain('Average time to get paid');
    expect(average?.textContent).toContain('14.5 days');
    expect(average?.textContent).toContain('Based on 7 paid invoices');
  });

  it('should not misrepresent a zero-day average as missing history', async () => {
    await setup(makeSummary({ averagePaymentDays: 0, paidCount: 1 }));

    const average = query('company-summary-average');
    expect(component.hasAveragePaymentDays).toBeTrue();
    expect(average?.textContent).toContain('0.0 days');
    expect(average?.textContent).toContain('Based on 1 paid invoices');
    expect(average?.textContent).not.toContain('No paid invoices yet');
  });

  it('should show a no-history message instead of a numeric average when there are no paid invoices', async () => {
    await setup(makeSummary({ paidCount: 0, averagePaymentDays: null }));

    const average = query('company-summary-average');
    expect(component.hasAveragePaymentDays).toBeFalse();
    expect(average?.textContent).toContain('No paid invoices yet');
    expect(average?.textContent).not.toContain('days');
  });
});
