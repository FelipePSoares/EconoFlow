import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Router } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideTranslateService } from '@ngx-translate/core';
import { ProjectOverviewComponent } from './project-overview.component';
import { PlanType } from '../../../core/enums/plan-type';
import { ProjectService } from '../../../core/services/project.service';
import { CategoryService } from '../../../core/services/category.service';
import { IncomeService } from '../../../core/services/income.service';
import { CompanyInvoiceService } from '../../../core/services/company-invoice.service';
import { ProjectOverviewRefreshService } from '../../../core/services/project-overview-refresh.service';
import { CompanyInvoiceSummary } from '../../../core/models/company-invoice';
import { PlanService } from '../../../core/services/plan.service';
import { GlobalService } from '../../../core/services/global.service';
import { CurrentDateService } from '../../../core/services/current-date.service';
import { Project } from '../../../core/models/project';
import { Plan } from '../../../core/models/plan';
import { UserProject } from '../../../core/models/user-project';

describe('ProjectOverviewComponent', () => {
  let fixture: ComponentFixture<ProjectOverviewComponent>;
  let component: ProjectOverviewComponent;
  let routerMock: jasmine.SpyObj<Router>;
  let projectServiceMock: jasmine.SpyObj<ProjectService>;
  let companyInvoiceServiceMock: jasmine.SpyObj<CompanyInvoiceService>;

  beforeEach(async () => {
    routerMock = jasmine.createSpyObj<Router>('Router', ['navigate']);
    projectServiceMock = jasmine.createSpyObj<ProjectService>(
      'ProjectService',
      ['getUserProject', 'selectUserProject', 'getYearlyInfo'],
      { selectedUserProject$: of(undefined) }
    );

    const userProject = new UserProject();
    userProject.project = new Project();
    userProject.project.id = 'project-1';
    userProject.project.name = 'Project One';
    projectServiceMock.getUserProject.and.returnValue(of(userProject));

    projectServiceMock.getYearlyInfo.and.returnValue(of({
      totalBudget: 2200,
      totalSpend: 1200,
      totalOverspend: 50,
      totalRemaining: 950,
      totalEarned: 3000
    }));

    companyInvoiceServiceMock = jasmine.createSpyObj<CompanyInvoiceService>('CompanyInvoiceService', ['getSummary']);
    companyInvoiceServiceMock.getSummary.and.returnValue(of({
      unpaidCount: 0,
      unpaidAmount: 0,
      overdueCount: 0,
      overdueAmount: 0,
      paidCount: 0,
      averagePaymentDays: null
    }));

    const plans: Plan[] = [
      {
        id: 'plan-1',
        projectId: 'project-1',
        type: PlanType.EmergencyReserve,
        name: 'Emergency Reserve',
        targetAmount: 5000,
        currentBalance: 1200,
        remaining: 3800,
        progress: 0.24,
        isArchived: false
      },
      {
        id: 'plan-2',
        projectId: 'project-1',
        type: PlanType.Saving,
        name: 'Savings',
        targetAmount: 10000,
        currentBalance: 800,
        remaining: 9200,
        progress: 0.08,
        isArchived: false
      }
    ];

    await TestBed.configureTestingModule({
      imports: [
        ProjectOverviewComponent
      ],
      providers: [
        provideNativeDateAdapter(),
        {
          provide: Router,
          useValue: routerMock
        },
        {
          provide: ProjectService,
          useValue: projectServiceMock
        },
        {
          provide: IncomeService,
          useValue: {
            get: () => of([
              {
                id: 'income-1',
                name: 'Salary',
                date: '2026-03-01',
                amount: 1200
              }
            ])
          }
        },
        {
          provide: CompanyInvoiceService,
          useValue: companyInvoiceServiceMock
        },
        {
          provide: PlanService,
          useValue: {
            getPlans: () => of(plans),
            getEntries: (_projectId: string, planId: string) => {
              if (planId === 'plan-1') {
                return of([
                  {
                    id: 'entry-1',
                    planId: 'plan-1',
                    date: new Date('2026-03-10T00:00:00Z'),
                    amountSigned: 250,
                    note: 'deposit'
                  },
                  {
                    id: 'entry-2',
                    planId: 'plan-1',
                    date: new Date('2026-02-10T00:00:00Z'),
                    amountSigned: 600,
                    note: 'older month'
                  }
                ]);
              }

              return of([
                {
                  id: 'entry-3',
                  planId: 'plan-2',
                  date: new Date('2026-03-20T00:00:00Z'),
                  amountSigned: -50,
                  note: 'withdraw'
                },
                {
                  id: 'entry-4',
                  planId: 'plan-2',
                  date: new Date('2026-03-21T00:00:00Z'),
                  amountSigned: 300,
                  note: 'deposit'
                }
              ]);
            }
          }
        },
        {
          provide: CategoryService,
          useValue: {
            get: () => of([
              {
                id: 'category-1',
                name: 'Living',
                isArchived: false,
                displayOrder: 0,
                expenses: [
                  {
                    id: 'expense-1',
                    name: 'Rent',
                    date: '2026-03-02',
                    amount: 400,
                    refundedAmount: 100,
                    netAmount: 300,
                    refunds: [
                      {
                        id: 'refund-1',
                        name: 'Partial refund',
                        date: '2026-03-03',
                        amount: 100
                      }
                    ],
                    budget: 500,
                    isDeductible: false,
                    attachments: [],
                    temporaryAttachmentIds: [],
                    items: []
                  }
                ]
              }
            ])
          }
        },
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
        {
          provide: CurrentDateService,
          useValue: {
            currentDate: new Date('2026-03-01T12:00:00')
          }
        },
        ...provideTranslateService()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ProjectOverviewComponent);
    component = fixture.componentInstance;
    component.projectId = 'project-1';
    fixture.detectChanges();
  });

  it('should calculate totals for income and expense', () => {
    expect(component.totalIncome).toBe(1200);
    expect(component.totalSaved).toBe(500);
    expect(component.totalExpense).toBe(300);
  });

  it('should calculate the monthly budget summary from the net expense amount', () => {
    expect(component.month).toEqual({ budget: 500, spend: 300, overspend: 0, remaining: 200 });
  });

  it('should use the net expense amount in the monthly chart series', () => {
    const expenseSeries = component.yearIncomeExpenseChartData.datasets[1].data;
    // Month keys are January, February and March; the fixture expense is in March.
    expect(expenseSeries).toEqual([0, 0, 300]);
  });

  it('should navigate to expense overview', () => {
    component.openExpenseOverview();

    expect(routerMock.navigate).toHaveBeenCalledWith(['/projects', 'project-1', 'expense-overview']);
  });

  it('should navigate to incomes', () => {
    component.openIncomes();

    expect(routerMock.navigate).toHaveBeenCalledWith(['/projects', 'project-1', 'incomes']);
  });

  it('should navigate to income plans page', () => {
    component.openIncomePlanMode();

    expect(routerMock.navigate).toHaveBeenCalledWith(['/projects', 'project-1', 'income-plans']);
  });

  it('should not load or render company invoice summary for a personal project', () => {
    expect(companyInvoiceServiceMock.getSummary).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="company-summary"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="company-project-badge"]')).toBeNull();
  });
});

describe('ProjectOverviewComponent - company invoices summary', () => {
  const summary: CompanyInvoiceSummary = {
    unpaidCount: 2,
    unpaidAmount: 9999,
    overdueCount: 1,
    overdueAmount: 300,
    paidCount: 3,
    averagePaymentDays: 14.5
  };

  async function setup(isCompany: boolean) {
    const companyInvoiceServiceMock = jasmine.createSpyObj<CompanyInvoiceService>('CompanyInvoiceService', ['getSummary']);
    companyInvoiceServiceMock.getSummary.and.returnValue(of(summary));

    const projectServiceMock = jasmine.createSpyObj<ProjectService>(
      'ProjectService',
      ['getUserProject', 'selectUserProject', 'getYearlyInfo'],
      { selectedUserProject$: of(undefined) }
    );
    projectServiceMock.getUserProject.and.returnValue(of({
      id: 'membership-1',
      userId: 'user-1',
      project: { id: 'project-1', name: 'Company One', preferredCurrency: 'USD', isCompany },
      role: 'Admin'
    } as unknown as UserProject));
    projectServiceMock.getYearlyInfo.and.returnValue(of({
      totalBudget: 0,
      totalSpend: 0,
      totalOverspend: 0,
      totalRemaining: 0,
      totalEarned: 100
    }));

    await TestBed.configureTestingModule({
      imports: [ProjectOverviewComponent],
      providers: [
        provideNativeDateAdapter(),
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', ['navigate']) },
        { provide: ProjectService, useValue: projectServiceMock },
        { provide: CompanyInvoiceService, useValue: companyInvoiceServiceMock },
        {
          provide: IncomeService,
          useValue: {
            get: () => of([
              { id: 'income-1', name: 'Paid income', date: '2026-03-02', amount: 100 }
            ])
          }
        },
        { provide: PlanService, useValue: { getPlans: () => of([]) } },
        { provide: CategoryService, useValue: { get: () => of([]) } },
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
        { provide: CurrentDateService, useValue: { currentDate: new Date('2026-03-01T12:00:00') } },
        ...provideTranslateService()
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ProjectOverviewComponent);
    const component = fixture.componentInstance;
    component.projectId = 'project-1';
    fixture.detectChanges();

    return { fixture, component, companyInvoiceServiceMock };
  }

  it('should load and render the company summary for a company project', async () => {
    const { fixture, component, companyInvoiceServiceMock } = await setup(true);

    expect(companyInvoiceServiceMock.getSummary).toHaveBeenCalledWith('project-1');
    expect(component.companySummary).toEqual(summary);
    expect(fixture.nativeElement.querySelector('[data-testid="company-summary"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="company-project-badge"]')).not.toBeNull();
  });

  it('should not load or render the company summary for a personal project', async () => {
    const { fixture, component, companyInvoiceServiceMock } = await setup(false);

    expect(companyInvoiceServiceMock.getSummary).not.toHaveBeenCalled();
    expect(component.companySummary).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="company-summary"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="company-project-badge"]')).toBeNull();
  });

  it('should keep outstanding invoices out of earned income and charts', async () => {
    const { component, fixture } = await setup(true);
    fixture.detectChanges();

    expect(component.companySummary?.unpaidAmount).toBe(9999);
    expect(component.totalIncome).toBe(100);
    const incomeSeriesTotal = component.yearIncomeExpenseChartData.datasets[0].data
      .reduce((total: number, value) => total + Number(value ?? 0), 0);
    expect(incomeSeriesTotal).toBe(100);
  });

  it('should refresh the summary after invoice changes request an overview refresh', async () => {
    const { companyInvoiceServiceMock } = await setup(true);
    const callsBefore = companyInvoiceServiceMock.getSummary.calls.count();

    TestBed.inject(ProjectOverviewRefreshService).requestRefresh('project-1');

    expect(companyInvoiceServiceMock.getSummary.calls.count()).toBe(callsBefore + 1);
  });
});
