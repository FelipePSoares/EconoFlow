/* eslint-disable @typescript-eslint/no-explicit-any */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, EMPTY } from 'rxjs';
import { PlanType } from '../../../core/enums/plan-type';
import { Plan } from '../../../core/models/plan';
import { CurrentDateService } from '../../../core/services/current-date.service';
import { GlobalService } from '../../../core/services/global.service';
import { IncomeService } from '../../../core/services/income.service';
import { CompanyInvoiceService } from '../../../core/services/company-invoice.service';
import { PlanService } from '../../../core/services/plan.service';
import { ProjectService } from '../../../core/services/project.service';
import { PageModalComponent } from '../../../core/components/page-modal/page-modal.component';
import { SwipeDeleteRowComponent } from '../../../core/components/swipe-delete-row/swipe-delete-row.component';
import { IncomeDto } from '../models/income-dto';
import { PlanAllocationDialogComponent } from '../plan-allocation-dialog/plan-allocation-dialog.component';
import { CompanyInvoicesComponent } from '../company-invoices/company-invoices.component';
import { ListIncomesComponent } from './list-incomes.component';

function makePlan(overrides: Partial<Plan> = {}): Plan {
  const plan = new Plan();
  plan.id = overrides.id ?? 'plan-1';
  plan.projectId = overrides.projectId ?? 'project-1';
  plan.type = overrides.type ?? PlanType.Saving;
  plan.name = overrides.name ?? 'Savings';
  plan.targetAmount = overrides.targetAmount ?? 10000;
  plan.currentBalance = overrides.currentBalance ?? 2000;
  plan.remaining = overrides.remaining ?? 8000;
  plan.progress = overrides.progress ?? 0.2;
  plan.isArchived = overrides.isArchived ?? false;
  return plan;
}

function makeIncome(): IncomeDto {
  const dto = new IncomeDto();
  dto.id = 'income-1';
  dto.name = 'Salary';
  dto.date = new Date('2026-03-01');
  dto.amount = 1200;
  return dto;
}

describe('ListIncomesComponent', () => {
  let fixture: ComponentFixture<ListIncomesComponent>;
  let component: ListIncomesComponent;
  let incomeServiceMock: jasmine.SpyObj<IncomeService>;
  let planServiceMock: jasmine.SpyObj<PlanService>;
  let dialogMock: jasmine.SpyObj<MatDialog>;
  let snackBarMock: jasmine.SpyObj<MatSnackBar>;
  let breakpointState: BehaviorSubject<BreakpointState>;
  let breakpointObserverMock: jasmine.SpyObj<BreakpointObserver>;
  let companyInvoiceServiceMock: jasmine.SpyObj<CompanyInvoiceService>;
  let selectedUserProject: BehaviorSubject<any>;

  beforeEach(async () => {
    const routerEvents = new BehaviorSubject(new NavigationEnd(
      1,
      '/projects/project-1/incomes',
      '/projects/project-1/incomes'
    ));

    const routerMock = {
      url: '/projects/project-1/incomes',
      events: routerEvents.asObservable(),
      navigate: jasmine.createSpy('navigate'),
      parseUrl: (url: string) => {
        const segments = url.split('?')[0].split('/').filter(Boolean).map(path => ({ path }));
        return {
          root: {
            children: {
              primary: { segments }
            }
          }
        } as unknown as ReturnType<Router['parseUrl']>;
      }
    } as unknown as Router;

    incomeServiceMock = jasmine.createSpyObj<IncomeService>('IncomeService', ['get', 'remove', 'restore', 'getAttachmentDownloadUrl']);
    incomeServiceMock.getAttachmentDownloadUrl.and.callFake(
      (projectId: string, incomeId: string, attachmentId: string) =>
        '/api/projects/' + projectId + '/incomes/' + incomeId + '/attachments/' + attachmentId
    );
    incomeServiceMock.get.and.returnValue(of([
      {
        id: 'income-1',
        name: 'Salary',
        amount: 1200,
        date: new Date('2026-03-01'),
        attachments: [],
        temporaryAttachmentIds: []
      }
    ]));
    incomeServiceMock.remove.and.returnValue(of(true));
    incomeServiceMock.restore.and.returnValue(of(true));

    snackBarMock = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    snackBarMock.open.and.returnValue({ onAction: () => EMPTY } as any);

    planServiceMock = jasmine.createSpyObj<PlanService>('PlanService', ['getPlans']);
    planServiceMock.getPlans.and.returnValue(of([]));

    dialogMock = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialogMock.open.and.returnValue({
      afterClosed: () => of(false)
    } as any);

    breakpointState = new BehaviorSubject<BreakpointState>({
      matches: true,
      breakpoints: { '(min-width: 720.01px)': true }
    });
    breakpointObserverMock = jasmine.createSpyObj<BreakpointObserver>('BreakpointObserver', ['observe']);
    breakpointObserverMock.observe.and.returnValue(breakpointState.asObservable());

    companyInvoiceServiceMock = jasmine.createSpyObj<CompanyInvoiceService>('CompanyInvoiceService', ['getAll']);
    companyInvoiceServiceMock.getAll.and.returnValue(of([]));

    selectedUserProject = new BehaviorSubject<any>({
      role: 'Admin',
      project: { id: 'project-1', name: 'Project One', isCompany: false }
    });

    await TestBed.configureTestingModule({
      imports: [
        ListIncomesComponent
      ],
      providers: [
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        {
          provide: Router,
          useValue: routerMock
        },
        {
          provide: MatDialog,
          useValue: dialogMock
        },
        {
          provide: MatSnackBar,
          useValue: snackBarMock
        },
        {
          provide: BreakpointObserver,
          useValue: breakpointObserverMock
        },
        {
          provide: IncomeService,
          useValue: incomeServiceMock
        },
        {
          provide: PlanService,
          useValue: planServiceMock
        },
        {
          provide: CompanyInvoiceService,
          useValue: companyInvoiceServiceMock
        },
        {
          provide: ProjectService,
          useValue: {
            selectedUserProject$: selectedUserProject.asObservable(),
            getUserProject: () => of({
              role: 'Admin',
              project: { id: 'project-1', name: 'Project One', isCompany: false }
            }),
            selectUserProject: jasmine.createSpy('selectUserProject')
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
            currentDate: new Date('2026-03-12T12:00:00')
          }
        },
        ...provideTranslateService()
      ]
    }).compileComponents();

    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', { ButtonDelete: 'Delete' });
    translateService.use('en');

    fixture = TestBed.createComponent(ListIncomesComponent);
    component = fixture.componentInstance;
    component.projectId = 'project-1';
    fixture.detectChanges();
  });

  it('should load incomes on init', () => {
    expect(incomeServiceMock.get).toHaveBeenCalledWith('project-1', jasmine.any(Date));
  });

  it('should enter create-income mode', () => {
    component.startCreateIncome();

    expect(component.isCreatingIncome).toBeTrue();
    expect(component.editingIncomeId).toBeNull();
  });

  it('should reload incomes after income is saved', () => {
    component.onIncomeSaved();

    expect(incomeServiceMock.get).toHaveBeenCalledTimes(2);
  });

  it('should reload data for selected date', () => {
    component.updateDate(new Date('2026-04-01T12:00:00'));

    expect(incomeServiceMock.get).toHaveBeenCalledTimes(2);
  });

  it('should open plan allocation dialog after creating income when active plans exist', () => {
    const activePlan = makePlan({ remaining: 5000 });
    planServiceMock.getPlans.and.returnValue(of([activePlan]));

    component.isCreatingIncome = true;
    component.onIncomeSaved(makeIncome());

    expect(planServiceMock.getPlans).toHaveBeenCalledWith('project-1');
    expect(dialogMock.open).toHaveBeenCalledWith(
      PageModalComponent,
      jasmine.objectContaining({
        data: jasmine.objectContaining({
          title: 'PlanAllocationDialogTitle',
          component: PlanAllocationDialogComponent
        })
      })
    );
  });

  it('should not open plan allocation dialog when editing income', () => {
    component.isCreatingIncome = false;
    component.editingIncomeId = 'income-1';
    component.onIncomeSaved(makeIncome());

    expect(planServiceMock.getPlans).not.toHaveBeenCalled();
  });

  it('should not open plan allocation dialog when no active plans exist', () => {
    planServiceMock.getPlans.and.returnValue(of([]));

    component.isCreatingIncome = true;
    component.onIncomeSaved(makeIncome());

    expect(planServiceMock.getPlans).toHaveBeenCalledWith('project-1');
    expect(dialogMock.open).not.toHaveBeenCalledWith(
      PageModalComponent,
      jasmine.anything()
    );
  });

  it('should not open plan allocation dialog when all plans are fully funded', () => {
    const fullyFundedPlan = makePlan({ remaining: 0 });
    planServiceMock.getPlans.and.returnValue(of([fullyFundedPlan]));

    component.isCreatingIncome = true;
    component.onIncomeSaved(makeIncome());

    expect(dialogMock.open).not.toHaveBeenCalledWith(
      PageModalComponent,
      jasmine.anything()
    );
  });

  it('should not check plans when onIncomeSaved called without income', () => {
    component.isCreatingIncome = true;
    component.onIncomeSaved();

    expect(planServiceMock.getPlans).not.toHaveBeenCalled();
  });

  describe('swipeDelete', () => {
    it('should optimistically remove the income from the list', () => {
      const income = makeIncome();
      (component as any).incomes.next([income]);

      component.swipeDelete(income);

      const remaining = (component as any).incomes.getValue() as IncomeDto[];
      expect(remaining.find(i => i.id === 'income-1')).toBeUndefined();
    });

    it('should call the remove API', () => {
      const income = makeIncome();
      (component as any).incomes.next([income]);

      component.swipeDelete(income);

      expect(incomeServiceMock.remove).toHaveBeenCalledWith('project-1', 'income-1');
    });

    it('should show a snackbar with undo action', () => {
      const income = makeIncome();
      (component as any).incomes.next([income]);

      component.swipeDelete(income);

      expect(snackBarMock.open).toHaveBeenCalled();
    });

    it('should call restore API and refill data when undo is clicked', () => {
      const actionSubject = new Subject<void>();
      snackBarMock.open.and.returnValue({ onAction: () => actionSubject.asObservable() } as any);

      const income = makeIncome();
      (component as any).incomes.next([income]);

      component.swipeDelete(income);
      actionSubject.next();

      expect(incomeServiceMock.restore).toHaveBeenCalledWith('project-1', 'income-1');
      expect(incomeServiceMock.get).toHaveBeenCalledTimes(2);
    });
  });

  describe('attachment downloads', () => {
    const makeAttachment = (id: string, name: string): any => ({
      id,
      name,
      contentType: 'application/pdf',
      size: 2048,
      attachmentType: 'General',
      isTemporary: false
    });

    const renderWithAttachments = (attachments: unknown[]): void => {
      const income = makeIncome();
      income.attachments = attachments as any;
      income.temporaryAttachmentIds = [];

      incomeServiceMock.get.and.returnValue(of([income]));

      fixture = TestBed.createComponent(ListIncomesComponent);
      component = fixture.componentInstance;
      component.projectId = 'project-1';
      fixture.detectChanges();
    };

    afterEach(() => {
      fixture?.destroy();
      document.querySelectorAll('.cdk-overlay-container').forEach(element => element.remove());
    });

    it('does not offer a download when the income has no attachments', () => {
      renderWithAttachments([]);

      expect(fixture.nativeElement.querySelector('[data-testid="income-attachment-flag"]')).toBeNull();
    });

    it('offers the attachment count as a download trigger', () => {
      renderWithAttachments([makeAttachment('att-1', 'payslip-january.pdf')]);

      const trigger = fixture.nativeElement.querySelector('[data-testid="income-attachment-flag"]');
      expect(trigger).not.toBeNull();
      expect(trigger.textContent).toContain('1');
    });

    it('lists every attachment with a download link to the backend attachment url', () => {
      renderWithAttachments([
        makeAttachment('att-1', 'payslip-january.pdf'),
        makeAttachment('att-2', 'payslip-february.pdf')
      ]);

      const trigger = fixture.nativeElement.querySelector('[data-testid="income-attachment-flag"]') as HTMLButtonElement;
      trigger.click();
      fixture.detectChanges();

      const links = Array.from(
        document.querySelectorAll('[data-testid="income-attachment-download"]')
      ) as HTMLAnchorElement[];

      expect(links.length).toBe(2);
      expect(links.map(link => link.textContent?.trim())).toEqual([
        'payslip-january.pdf',
        'payslip-february.pdf'
      ]);
      expect(links.map(link => link.getAttribute('href'))).toEqual([
        '/api/projects/project-1/incomes/income-1/attachments/att-1',
        '/api/projects/project-1/incomes/income-1/attachments/att-2'
      ]);
      expect(incomeServiceMock.getAttachmentDownloadUrl).toHaveBeenCalledWith('project-1', 'income-1', 'att-1');
      expect(incomeServiceMock.getAttachmentDownloadUrl).toHaveBeenCalledWith('project-1', 'income-1', 'att-2');
    });
  });

  describe('responsive delete action', () => {
    function renderIncomes(...incomes: IncomeDto[]): void {
      (component as any).incomes.next(incomes);
      fixture.detectChanges();
    }

    function swipeRows(): SwipeDeleteRowComponent[] {
      return fixture.debugElement
        .queryAll(By.directive(SwipeDeleteRowComponent))
        .map(row => row.componentInstance as SwipeDeleteRowComponent);
    }

    function query(testId: string): HTMLElement | null {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    }

    it('should observe the 720px breakpoint on init', () => {
      expect(breakpointObserverMock.observe).toHaveBeenCalledWith('(min-width: 720.01px)');
    });

    it('should show a delete button beside the edit action above 720px', () => {
      renderIncomes(makeIncome());

      const deleteButton = query('delete-income-button');
      expect(deleteButton).not.toBeNull();
      expect(deleteButton?.closest('.list-group-item')?.querySelector('button[name="edit"]')).not.toBeNull();
      expect(deleteButton?.getAttribute('aria-label')).toBe('Delete');
      expect(deleteButton?.getAttribute('title')).toBe('Delete');
      expect(deleteButton?.querySelector('i.bi-trash')).not.toBeNull();
    });

    it('should delete the income when the wide-screen delete button is clicked', () => {
      renderIncomes(makeIncome());

      query('delete-income-button')?.click();
      fixture.detectChanges();

      expect(incomeServiceMock.remove).toHaveBeenCalledWith('project-1', 'income-1');
      expect(snackBarMock.open).toHaveBeenCalled();
    });

    it('should disable swipe-to-delete above 720px', () => {
      renderIncomes(makeIncome());

      expect(swipeRows().length).toBe(1);
      expect(swipeRows().every(row => row.disabled)).toBeTrue();
    });

    it('should keep swipe-to-delete and hide the delete button at 720px or below', () => {
      breakpointState.next({
        matches: false,
        breakpoints: { '(min-width: 720.01px)': false }
      });
      renderIncomes(makeIncome());

      expect(query('delete-income-button')).toBeNull();
      expect(swipeRows().length).toBe(1);
      expect(swipeRows().every(row => row.disabled)).toBeFalse();
    });

    it('should follow viewport changes across the breakpoint', () => {
      renderIncomes(makeIncome());
      expect(query('delete-income-button')).not.toBeNull();
      expect(swipeRows()[0].disabled).toBeTrue();

      breakpointState.next({
        matches: false,
        breakpoints: { '(min-width: 720.01px)': false }
      });
      fixture.detectChanges();
      expect(query('delete-income-button')).toBeNull();
      expect(swipeRows()[0].disabled).toBeFalse();

      breakpointState.next({
        matches: true,
        breakpoints: { '(min-width: 720.01px)': true }
      });
      fixture.detectChanges();
      expect(query('delete-income-button')).not.toBeNull();
      expect(swipeRows()[0].disabled).toBeTrue();
    });

    it('should close an open swipe row when the viewport becomes wide', () => {
      breakpointState.next({
        matches: false,
        breakpoints: { '(min-width: 720.01px)': false }
      });
      renderIncomes(makeIncome());
      const row = swipeRows()[0];
      row.offset.set(-70);
      row.isOpen.set(true);

      breakpointState.next({
        matches: true,
        breakpoints: { '(min-width: 720.01px)': true }
      });
      fixture.detectChanges();

      expect(row.offset()).toBe(0);
      expect(row.isOpen()).toBeFalse();
    });

    it('should not show delete controls or enable swipe for viewers', () => {
      component.userProject = {
        role: 'Viewer',
        project: { id: 'project-1', name: 'Project One' }
      } as any;
      renderIncomes(makeIncome());

      expect(query('delete-income-button')).toBeNull();
      expect(swipeRows().every(row => row.disabled)).toBeTrue();
    });
  });

  describe('company invoices area', () => {
    function companyProject(role = 'Admin'): any {
      return {
        role,
        project: { id: 'project-1', name: 'Project One', isCompany: true }
      };
    }

    it('should not render the company invoice area for personal projects', () => {
      expect(fixture.nativeElement.querySelector('[data-testid="company-invoices"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-company-invoices')).toBeNull();
    });

    it('should render the company invoice area for company projects', () => {
      selectedUserProject.next(companyProject());
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-company-invoices')).not.toBeNull();
      expect(companyInvoiceServiceMock.getAll).toHaveBeenCalledWith('project-1');
    });

    it('should render the company badge next to the project name for company projects', () => {
      selectedUserProject.next(companyProject());
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="company-project-badge"]')).not.toBeNull();
    });

    it('should keep the existing monthly paid income list for company projects', () => {
      selectedUserProject.next(companyProject());
      fixture.detectChanges();

      expect(incomeServiceMock.get).toHaveBeenCalledWith('project-1', jasmine.any(Date));
      expect(fixture.nativeElement.querySelector('[data-testid="income-default-mode"]')).not.toBeNull();
    });

    it('should reload monthly paid incomes for the selected month, never for today, after invoice changes', () => {
      selectedUserProject.next(companyProject());
      fixture.detectChanges();

      component.updateDate(new Date('2026-01-15T12:00:00'));
      incomeServiceMock.get.calls.reset();

      component.onCompanyInvoicesChanged();

      expect(incomeServiceMock.get).toHaveBeenCalledTimes(1);
      const requestedDate = incomeServiceMock.get.calls.mostRecent().args[1] as Date;
      expect(requestedDate.getFullYear()).toBe(2026);
      expect(requestedDate.getMonth()).toBe(0);
    });

    it('should refresh the monthly list when the company invoice panel reports a change', () => {
      selectedUserProject.next(companyProject());
      fixture.detectChanges();
      const child = fixture.debugElement.query(By.directive(CompanyInvoicesComponent))
        .componentInstance as CompanyInvoicesComponent;
      incomeServiceMock.get.calls.reset();

      child.changed.emit();
      fixture.detectChanges();

      expect(incomeServiceMock.get).toHaveBeenCalledTimes(1);
    });
  });
});
