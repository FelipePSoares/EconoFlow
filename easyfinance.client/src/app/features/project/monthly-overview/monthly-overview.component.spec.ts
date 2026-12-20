import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of } from 'rxjs';
import { MonthlyOverviewComponent } from './monthly-overview.component';
import { ProjectService } from '../../../core/services/project.service';
import { IncomeService } from '../../../core/services/income.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrentDateService } from '../../../core/services/current-date.service';
import { GlobalService } from '../../../core/services/global.service';

describe('MonthlyOverviewComponent net expenses', () => {
  let fixture: ComponentFixture<MonthlyOverviewComponent>;
  let component: MonthlyOverviewComponent;

  beforeEach(async () => {
    const routeStub = {
      queryParamMap: new BehaviorSubject(convertToParamMap({ month: '2025-03' }))
    };

    await TestBed.configureTestingModule({
      imports: [MonthlyOverviewComponent, NoopAnimationsModule],
      providers: [
        provideNativeDateAdapter(),
        provideTranslateService(),
        { provide: ActivatedRoute, useValue: routeStub },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        {
          provide: ProjectService,
          useValue: {
            selectedUserProject$: of(undefined),
            getUserProject: () => of({ project: { id: 'project-1', name: 'Project One' } }),
            selectUserProject: jasmine.createSpy('selectUserProject')
          }
        },
        {
          provide: IncomeService,
          useValue: { get: () => of([]) }
        },
        {
          provide: CategoryService,
          useValue: {
            get: () => of([
              {
                id: 'category-1',
                name: 'Food',
                isArchived: false,
                expenses: [
                  {
                    id: 'expense-1',
                    name: 'Groceries',
                    date: '2025-03-05',
                    amount: 100,
                    refundedAmount: 30,
                    netAmount: 70,
                    refunds: [{ id: 'refund-1', name: 'Returned', date: '2025-03-06', amount: 30 }],
                    budget: 200,
                    isDeductible: false,
                    items: []
                  },
                  {
                    id: 'expense-2',
                    name: 'Split purchase',
                    date: '2025-03-10',
                    amount: 80,
                    refundedAmount: 20,
                    netAmount: 60,
                    refunds: [{ id: 'refund-2', name: 'Returned', date: '2025-03-11', amount: 20 }],
                    budget: 100,
                    isDeductible: false,
                    items: [
                      { id: 'item-1', name: 'Part A', date: '2025-03-12', amount: 50, isDeductible: false },
                      { id: 'item-2', name: 'Part B', date: '2025-03-20', amount: 30, isDeductible: false }
                    ]
                  }
                ]
              }
            ])
          }
        },
        {
          provide: CurrentDateService,
          useValue: { currentDate: new Date('2025-03-01T12:00:00') }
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
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MonthlyOverviewComponent);
    component = fixture.componentInstance;
    component.projectId = 'project-1';
    fixture.detectChanges();
  });

  it('calculates total expenses from the net expense amounts', () => {
    expect(component.totalExpenses).toBe(130);
    expect(component.balance).toBe(-130);
  });

  it('uses net expense amounts for the category chart and insights', () => {
    expect(component.expenseChartData.datasets[0].data).toEqual([130]);
    expect(component.expenseInsights).toEqual([{ name: 'Food', amount: 130, percentage: 100 }]);
  });

  it('uses one net row for refunded itemised expenses on their expense date', () => {
    const cumulativeExpense = component.dailyIncomeExpenseChartData.datasets[1].data as number[];

    expect(cumulativeExpense[4]).toBe(70); // day 5
    expect(cumulativeExpense[9]).toBe(130); // day 10
    expect(cumulativeExpense[cumulativeExpense.length - 1]).toBe(130);
  });
});
