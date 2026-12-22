/* eslint-disable @typescript-eslint/no-explicit-any */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, EMPTY } from 'rxjs';
import { SwipeDeleteRowComponent } from '../../../core/components/swipe-delete-row/swipe-delete-row.component';
import { CategoryService } from '../../../core/services/category.service';
import { CurrentDateService } from '../../../core/services/current-date.service';
import { GlobalService } from '../../../core/services/global.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { ProjectService } from '../../../core/services/project.service';
import { ExpenseDto } from '../models/expense-dto';
import { ExpenseItemDto } from '../models/expense-item-dto';
import { RefundDto } from '../models/refund-dto';
import { ListExpensesComponent } from './list-expenses.component';

function makeExpense(overrides: Partial<ExpenseDto> = {}): ExpenseDto {
  const dto = new ExpenseDto();
  dto.id = overrides.id ?? 'expense-1';
  dto.name = overrides.name ?? 'Groceries';
  dto.date = overrides.date ?? new Date('2026-03-01');
  dto.amount = overrides.amount ?? 100;
  dto.budget = overrides.budget ?? 200;
  dto.items = overrides.items ?? [];
  dto.refunds = overrides.refunds ?? [];
  dto.refundedAmount = overrides.refundedAmount ?? dto.refunds.reduce((sum, refund) => sum + refund.amount, 0);
  dto.netAmount = overrides.netAmount ?? dto.amount - dto.refundedAmount;
  dto.isDeductible = overrides.isDeductible ?? false;
  dto.attachments = overrides.attachments ?? [];
  dto.temporaryAttachmentIds = overrides.temporaryAttachmentIds ?? [];
  return dto;
}

function makeRefund(overrides: Partial<RefundDto> = {}): RefundDto {
  const dto = new RefundDto();
  dto.id = overrides.id ?? 'refund-1';
  dto.name = overrides.name ?? 'Returned item';
  dto.date = overrides.date ?? new Date('2026-03-02');
  dto.amount = overrides.amount ?? 30;
  return dto;
}

function makeItem(overrides: Partial<ExpenseItemDto> = {}): ExpenseItemDto {
  const dto = new ExpenseItemDto();
  dto.id = overrides.id ?? 'item-1';
  dto.name = overrides.name ?? 'Bread';
  dto.date = overrides.date ?? new Date('2026-03-01');
  dto.amount = overrides.amount ?? 20;
  dto.isDeductible = overrides.isDeductible ?? false;
  dto.attachments = overrides.attachments ?? [];
  dto.temporaryAttachmentIds = overrides.temporaryAttachmentIds ?? [];
  dto.items = overrides.items ?? [];
  dto.refunds = overrides.refunds ?? [];
  dto.refundedAmount = overrides.refundedAmount ?? dto.refunds.reduce((sum, refund) => sum + refund.amount, 0);
  dto.netAmount = overrides.netAmount ?? dto.amount - dto.refundedAmount;
  return dto;
}

describe('ListExpensesComponent', () => {
  let fixture: ComponentFixture<ListExpensesComponent>;
  let component: ListExpensesComponent;
  let expenseServiceMock: jasmine.SpyObj<ExpenseService>;
  let categoryServiceMock: jasmine.SpyObj<CategoryService>;
  let dialogMock: jasmine.SpyObj<MatDialog>;
  let snackBarMock: jasmine.SpyObj<MatSnackBar>;
  let userProjectSubject: BehaviorSubject<any>;
  let breakpointState: BehaviorSubject<BreakpointState>;
  let breakpointObserverMock: jasmine.SpyObj<BreakpointObserver>;

  beforeEach(async () => {
    const routerEvents = new BehaviorSubject(new NavigationEnd(
      1,
      '/projects/project-1/categories/cat-1/expenses',
      '/projects/project-1/categories/cat-1/expenses'
    ));

    const routerMock = {
      url: '/projects/project-1/categories/cat-1/expenses',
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

    expenseServiceMock = jasmine.createSpyObj<ExpenseService>('ExpenseService', [
      'get', 'remove', 'restore', 'removeItem', 'restoreItem', 'removeRefund', 'restoreRefund'
    ]);
    expenseServiceMock.get.and.returnValue(of([]));
    expenseServiceMock.remove.and.returnValue(of(true));
    expenseServiceMock.restore.and.returnValue(of(true));
    expenseServiceMock.removeItem.and.returnValue(of(true));
    expenseServiceMock.restoreItem.and.returnValue(of(true));
    expenseServiceMock.removeRefund.and.returnValue(of(true));
    expenseServiceMock.restoreRefund.and.returnValue(of(true));

    userProjectSubject = new BehaviorSubject({
      role: 'Admin',
      project: { id: 'project-1', name: 'Project One' }
    });

    categoryServiceMock = jasmine.createSpyObj<CategoryService>('CategoryService', ['getById']);
    categoryServiceMock.getById.and.returnValue(of({ id: 'cat-1', name: 'Food', isArchived: false } as any));

    snackBarMock = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    snackBarMock.open.and.returnValue({ onAction: () => EMPTY } as any);

    dialogMock = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialogMock.open.and.returnValue({ afterClosed: () => of(false) } as any);

    breakpointState = new BehaviorSubject<BreakpointState>({
      matches: true,
      breakpoints: { '(min-width: 720.01px)': true }
    });
    breakpointObserverMock = jasmine.createSpyObj<BreakpointObserver>('BreakpointObserver', ['observe']);
    breakpointObserverMock.observe.and.returnValue(breakpointState.asObservable());

    await TestBed.configureTestingModule({
      imports: [
        ListExpensesComponent
      ],
      providers: [
        provideNativeDateAdapter(),
        { provide: Router, useValue: routerMock },
        { provide: MatDialog, useValue: dialogMock },
        { provide: MatSnackBar, useValue: snackBarMock },
        { provide: BreakpointObserver, useValue: breakpointObserverMock },
        { provide: ExpenseService, useValue: expenseServiceMock },
        { provide: CategoryService, useValue: categoryServiceMock },
        {
          provide: ProjectService,
          useValue: {
            selectedUserProject$: userProjectSubject.asObservable(),
            getUserProject: () => of(userProjectSubject.value),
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
          useValue: { currentDate: new Date('2026-03-12T12:00:00') }
        },
        ...provideTranslateService()
      ]
    }).compileComponents();

    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', {
      RefundedSummary: 'Refunded {{refunded}} - Net {{net}}',
      RefundSummarySingle: '1 refund · {{amount}} back',
      RefundSummaryPlural: '{{count}} refunds · {{amount}} back',
      ButtonDelete: 'Delete',
      ButtonMove: 'Move',
      ButtonEditItem: 'Edit',
      ButtonAddRefund: 'Add refund',
      Actions: 'Actions'
    });
    translateService.use('en');

    fixture = TestBed.createComponent(ListExpensesComponent);
    component = fixture.componentInstance;
    component.projectId = 'project-1';
    component.categoryId = 'cat-1';
    fixture.detectChanges();
  });

  it('should load expenses on init', () => {
    expect(expenseServiceMock.get).toHaveBeenCalledWith('project-1', 'cat-1', jasmine.any(Date));
  });

  describe('swipeDeleteExpense', () => {
    it('should optimistically remove the expense from the list', () => {
      const expense = makeExpense();
      (component as any).expenses.next([expense]);

      component.swipeDeleteExpense(expense);

      const remaining = (component as any).expenses.getValue() as ExpenseDto[];
      expect(remaining.find(e => e.id === 'expense-1')).toBeUndefined();
    });

    it('should call the remove API', () => {
      const expense = makeExpense();
      (component as any).expenses.next([expense]);

      component.swipeDeleteExpense(expense);

      expect(expenseServiceMock.remove).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1');
    });

    it('should show a snackbar with undo action', () => {
      const expense = makeExpense();
      (component as any).expenses.next([expense]);

      component.swipeDeleteExpense(expense);

      expect(snackBarMock.open).toHaveBeenCalled();
    });

    it('should call restore API and refill data when undo is clicked', () => {
      const actionSubject = new Subject<void>();
      snackBarMock.open.and.returnValue({ onAction: () => actionSubject.asObservable() } as any);

      const expense = makeExpense();
      (component as any).expenses.next([expense]);

      component.swipeDeleteExpense(expense);
      actionSubject.next();

      expect(expenseServiceMock.restore).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1');
      expect(expenseServiceMock.get).toHaveBeenCalledTimes(2);
    });
  });

  describe('swipeDeleteSubExpense', () => {
    it('should optimistically remove the sub-expense from the parent', () => {
      const item = makeItem();
      const expense = makeExpense({ items: [item] });
      (component as any).expenses.next([expense]);

      component.swipeDeleteSubExpense(expense, item);

      const remaining = (component as any).expenses.getValue() as ExpenseDto[];
      expect(remaining[0].items.find(i => i.id === 'item-1')).toBeUndefined();
    });

    it('should call the removeItem API', () => {
      const item = makeItem();
      const expense = makeExpense({ items: [item] });
      (component as any).expenses.next([expense]);

      component.swipeDeleteSubExpense(expense, item);

      expect(expenseServiceMock.removeItem).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1', 'item-1');
    });

    it('should show a snackbar with undo action', () => {
      const item = makeItem();
      const expense = makeExpense({ items: [item] });
      (component as any).expenses.next([expense]);

      component.swipeDeleteSubExpense(expense, item);

      expect(snackBarMock.open).toHaveBeenCalled();
    });

    it('should call restoreItem API and refill data when undo is clicked', () => {
      const actionSubject = new Subject<void>();
      snackBarMock.open.and.returnValue({ onAction: () => actionSubject.asObservable() } as any);

      const item = makeItem();
      const expense = makeExpense({ items: [item] });
      (component as any).expenses.next([expense]);

      component.swipeDeleteSubExpense(expense, item);
      actionSubject.next();

      expect(expenseServiceMock.restoreItem).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1', 'item-1');
      expect(expenseServiceMock.get).toHaveBeenCalledTimes(2);
    });

    it('should preserve ExpenseDto prototype methods on the parent after item removal', () => {
      const item = makeItem();
      const expense = makeExpense({ items: [item] });
      (component as any).expenses.next([expense]);

      component.swipeDeleteSubExpense(expense, item);

      const remaining = (component as any).expenses.getValue() as ExpenseDto[];
      expect(remaining[0]).toBeInstanceOf(ExpenseDto);
      expect(() => remaining[0].getSpend()).not.toThrow();
    });
  });

  describe('snackbar positioning', () => {
    it('swipeDeleteExpense should open snackbar with center-bottom position', () => {
      const expense = makeExpense();
      (component as any).expenses.next([expense]);
      component.swipeDeleteExpense(expense);
      expect(snackBarMock.open).toHaveBeenCalledWith(
        jasmine.any(String),
        jasmine.any(String),
        jasmine.objectContaining({ horizontalPosition: 'center', verticalPosition: 'bottom' }),
      );
    });

    it('swipeDeleteSubExpense should open snackbar with center-bottom position', () => {
      const item = makeItem();
      const expense = makeExpense({ items: [item] });
      (component as any).expenses.next([expense]);
      component.swipeDeleteSubExpense(expense, item);
      expect(snackBarMock.open).toHaveBeenCalledWith(
        jasmine.any(String),
        jasmine.any(String),
        jasmine.objectContaining({ horizontalPosition: 'center', verticalPosition: 'bottom' }),
      );
    });
  });

  describe('refunds', () => {
    const byTestId = (id: string): HTMLElement | null =>
      fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

    it('should render a refunded indicator with the refunded and net amounts', () => {
      const refund = makeRefund({ amount: 30 });
      const expense = makeExpense({ amount: 100, refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);
      fixture.detectChanges();

      const indicator = fixture.nativeElement.querySelector('[data-testid="expense-refunded-flag"]');
      expect(indicator).not.toBeNull();
      expect(indicator.textContent).toContain('30');
      expect(indicator.textContent).toContain('70');
    });

    it('should not render a refunded indicator for expenses without refunds', () => {
      const expense = makeExpense();
      (component as any).expenses.next([expense]);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="expense-refunded-flag"]')).toBeNull();
    });

    it('should show the refund action to managers', () => {
      userProjectSubject.next({
        role: 'Manager',
        project: { id: 'project-1', name: 'Project One' }
      });
      fixture.detectChanges();
      const expense = makeExpense();
      (component as any).expenses.next([expense]);
      fixture.detectChanges();

      expect(component.canManageRefunds()).toBeTrue();
      expect(fixture.nativeElement.querySelector('[data-testid="add-refund-action"]')).not.toBeNull();
    });

    it('should move refund actions onto items when the expense is itemised', () => {
      const refund = makeRefund({ expenseItemId: 'item-1' });
      const item = makeItem({ amount: 60, refunds: [refund], refundedAmount: 30, netAmount: 30 });
      const expense = makeExpense({ amount: 60, items: [item], refunds: [refund], refundedAmount: 30, netAmount: 30 });
      (component as any).expenses.next([expense]);
      fixture.detectChanges();
      component.toggleExpand(expense.id);
      fixture.detectChanges();

      expect(byTestId('expense-refunds-section')).toBeNull();
      expect(byTestId('item-refund-toggle-item-1')).not.toBeNull();
      expect(byTestId('item-refund-row')).toBeNull();

      byTestId('item-refund-toggle-item-1')?.click();
      fixture.detectChanges();

      expect(byTestId('item-refund-row')).not.toBeNull();
      expect(byTestId('item-refund-add-item-1')).not.toBeNull();

      byTestId('item-refund-add-item-1')?.click();
      fixture.detectChanges();

      expect(component.isCreatingRefund(expense, item)).toBeTrue();
      expect(byTestId('refund-target-hint')?.textContent).toContain('Bread');
    });

    it('should not show refund write controls to viewers', () => {
      userProjectSubject.next({
        role: 'Viewer',
        project: { id: 'project-1', name: 'Project One' }
      });
      fixture.detectChanges();
      const refund = makeRefund();
      const expense = makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);
      component.toggleExpand(expense.id);
      fixture.detectChanges();

      expect(component.canManageRefunds()).toBeFalse();
      expect(fixture.nativeElement.querySelector('[data-testid="add-refund-action"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="expense-refund-add-expense-1"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="expense-refund-row"]')).toBeNull();

      byTestId('expense-refund-toggle-expense-1')?.click();
      fixture.detectChanges();

      expect(byTestId('expense-refund-row')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="edit-refund-button"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="expense-refund-add-expense-1"]')).toBeNull();
    });

    it('should render the refunds of an expanded expense with name, date and amount', () => {
      const refund = makeRefund({ name: 'Returned shoes', amount: 30 });
      const expense = makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);
      component.toggleExpand(expense.id);
      fixture.detectChanges();
      expect(byTestId('expense-refund-row')).toBeNull();

      byTestId('expense-refund-toggle-expense-1')?.click();
      fixture.detectChanges();

      const row = fixture.nativeElement.querySelector('[data-testid="expense-refund-row"]');
      expect(row).not.toBeNull();
      expect(row.textContent).toContain('Returned shoes');
      expect(row.textContent).toContain('30');
    });

    it('should keep item refunds collapsed behind a refund summary chip and toggle them', () => {
      const refund = makeRefund({ expenseItemId: 'item-1' });
      const item = makeItem({ amount: 60, refunds: [refund], refundedAmount: 30, netAmount: 30 });
      const expense = makeExpense({ amount: 60, items: [item], refunds: [refund], refundedAmount: 30, netAmount: 30 });
      (component as any).expenses.next([expense]);
      fixture.detectChanges();
      component.toggleExpand(expense.id);
      fixture.detectChanges();

      expect(byTestId('item-net-amount-item-1')?.textContent).toContain('30');
      expect(byTestId('item-gross-amount-item-1')?.textContent).toContain('60');
      expect(byTestId('item-refunded-flag')).toBeNull();
      expect(byTestId('item-refund-row')).toBeNull();

      const toggle = byTestId('item-refund-toggle-item-1');
      expect(toggle).not.toBeNull();
      expect(toggle?.getAttribute('aria-expanded')).toBe('false');
      expect(toggle?.textContent).toContain('1 refund');
      expect(toggle?.textContent).toContain('30');

      toggle?.click();
      fixture.detectChanges();

      expect(byTestId('item-refund-toggle-item-1')?.getAttribute('aria-expanded')).toBe('true');
      expect(byTestId('item-refund-row')).not.toBeNull();

      byTestId('item-refund-toggle-item-1')?.click();
      fixture.detectChanges();

      expect(byTestId('item-refund-toggle-item-1')?.getAttribute('aria-expanded')).toBe('false');
      expect(byTestId('item-refund-row')).toBeNull();
    });

    it('should show a compact add-refund action for an unreimbursed item with no empty block', () => {
      const item = makeItem({ amount: 20, refunds: [], refundedAmount: 0, netAmount: 20 });
      const expense = makeExpense({ amount: 20, items: [item], refunds: [], refundedAmount: 0, netAmount: 20 });
      (component as any).expenses.next([expense]);
      fixture.detectChanges();
      component.toggleExpand(expense.id);
      fixture.detectChanges();

      expect(byTestId('item-refund-add-item-1')).not.toBeNull();
      expect(byTestId('item-refunds-section-item-1')).toBeNull();
      expect(byTestId('item-refunds-empty-item-1')).toBeNull();
      expect(byTestId('item-refund-add-item-1')?.classList.contains('refund-add-link')).toBeTrue();
      expect(byTestId('item-refund-add-item-1')?.classList.contains('btn-outline-primary')).toBeFalse();

      byTestId('item-refund-add-item-1')?.click();
      fixture.detectChanges();

      expect(component.isCreatingRefund(expense, item)).toBeTrue();
      expect(fixture.nativeElement.querySelector('app-refund')).not.toBeNull();
    });

    it('should keep direct refunds collapsed until the expense refund summary is expanded', () => {
      const refund = makeRefund({ name: 'Returned shoes', amount: 30 });
      const expense = makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);
      component.toggleExpand(expense.id);
      fixture.detectChanges();

      const toggle = byTestId('expense-refund-toggle-expense-1');
      expect(toggle).not.toBeNull();
      expect(toggle?.getAttribute('aria-expanded')).toBe('false');
      expect(byTestId('expense-refund-row')).toBeNull();

      toggle?.click();
      fixture.detectChanges();

      expect(byTestId('expense-refund-toggle-expense-1')?.getAttribute('aria-expanded')).toBe('true');
      expect(byTestId('expense-refund-row')).not.toBeNull();
    });

    it('should open the inline refund form from the add refund action', () => {
      const expense = makeExpense();
      (component as any).expenses.next([expense]);
      fixture.detectChanges();

      component.startCreateRefund(expense);
      fixture.detectChanges();

      expect(component.isCreatingRefund(expense)).toBeTrue();
      expect(component.isExpanded(expense.id)).toBeTrue();
      expect(fixture.nativeElement.querySelector('app-refund')).not.toBeNull();
    });

    it('should open the inline refund form for editing', () => {
      const refund = makeRefund();
      const expense = makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);
      fixture.detectChanges();

      component.startEditRefund(expense, refund);
      fixture.detectChanges();

      expect(component.isEditingRefund(expense, refund)).toBeTrue();
      expect(fixture.nativeElement.querySelector('app-refund')).not.toBeNull();
    });

    it('should cancel the refund form and refill data after a refund is saved', () => {
      const expense = makeExpense();
      (component as any).expenses.next([expense]);

      component.startCreateRefund(expense);
      expect(component.isCreatingRefund(expense)).toBeTrue();

      component.cancelRefundForm();
      expect(component.isCreatingRefund(expense)).toBeFalse();

      component.startCreateRefund(expense);
      component.onRefundSaved();

      expect(component.isCreatingRefund(expense)).toBeFalse();
      expect(expenseServiceMock.get).toHaveBeenCalledTimes(2);
    });

    it('should optimistically remove a deleted refund and refresh its totals', () => {
      const refund = makeRefund();
      const expense = makeExpense({ amount: 100, refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);

      component.swipeDeleteRefund(expense, refund);

      const remaining = (component as any).expenses.getValue() as ExpenseDto[];
      expect(remaining[0].refunds).toEqual([]);
      expect(remaining[0].refundedAmount).toBe(0);
      expect(remaining[0].netAmount).toBe(100);
      expect(remaining[0]).toBeInstanceOf(ExpenseDto);
      expect(remaining[0].getSpend()).toBe(100);
    });

    it('should call the removeRefund API and show an undo snackbar', () => {
      const refund = makeRefund();
      const expense = makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);

      component.swipeDeleteRefund(expense, refund);

      expect(expenseServiceMock.removeRefund).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1', 'refund-1');
      expect(snackBarMock.open).toHaveBeenCalledWith(
        jasmine.any(String),
        jasmine.any(String),
        jasmine.objectContaining({ horizontalPosition: 'center', verticalPosition: 'bottom' })
      );
    });

    it('should call restoreRefund and refill data when undo is clicked', () => {
      const actionSubject = new Subject<void>();
      snackBarMock.open.and.returnValue({ onAction: () => actionSubject.asObservable() } as any);

      const refund = makeRefund();
      const expense = makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 });
      (component as any).expenses.next([expense]);

      component.swipeDeleteRefund(expense, refund);
      actionSubject.next();

      expect(expenseServiceMock.restoreRefund).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1', 'refund-1');
      expect(expenseServiceMock.get).toHaveBeenCalledTimes(2);
    });
  });

  describe('responsive delete action', () => {
    function renderExpenses(...expenses: ExpenseDto[]): void {
      (component as any).expenses.next(expenses);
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

    function openItemActions(): void {
      query('item-actions-toggle-item-1')?.click();
      fixture.detectChanges();
    }

    it('should observe the 720px breakpoint on init', () => {
      expect(breakpointObserverMock.observe).toHaveBeenCalledWith('(min-width: 720.01px)');
    });

    it('should show a delete button beside the move and refund buttons above 720px', () => {
      renderExpenses(makeExpense());

      const deleteButton = query('delete-expense-button');
      expect(deleteButton).not.toBeNull();
      expect(deleteButton?.closest('.btn-group')?.querySelector('button[name="move"]')).not.toBeNull();
      expect(deleteButton?.closest('.btn-group')?.querySelector('[data-testid="add-refund-action"]')).not.toBeNull();
      expect(deleteButton?.getAttribute('aria-label')).toBe('Delete');
      expect(deleteButton?.getAttribute('title')).toBe('Delete');
      expect(deleteButton?.querySelector('i.bi-trash')).not.toBeNull();
    });

    it('should delete the expense when the wide-screen delete button is clicked', () => {
      renderExpenses(makeExpense());

      query('delete-expense-button')?.click();
      fixture.detectChanges();

      expect(expenseServiceMock.remove).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1');
      expect(snackBarMock.open).toHaveBeenCalled();
    });

    it('should disable swipe-to-delete above 720px', () => {
      renderExpenses(makeExpense());

      expect(swipeRows().length).toBe(1);
      expect(swipeRows().every(row => row.disabled)).toBeTrue();
    });

    it('should keep swipe-to-delete and hide the delete button at 720px or below', () => {
      breakpointState.next({
        matches: false,
        breakpoints: { '(min-width: 720.01px)': false }
      });
      renderExpenses(makeExpense());

      expect(query('delete-expense-button')).toBeNull();
      expect(swipeRows().length).toBe(1);
      expect(swipeRows().every(row => row.disabled)).toBeFalse();
    });

    it('should follow viewport changes across the breakpoint', () => {
      renderExpenses(makeExpense());
      expect(query('delete-expense-button')).not.toBeNull();
      expect(swipeRows()[0].disabled).toBeTrue();

      breakpointState.next({
        matches: false,
        breakpoints: { '(min-width: 720.01px)': false }
      });
      fixture.detectChanges();
      expect(query('delete-expense-button')).toBeNull();
      expect(swipeRows()[0].disabled).toBeFalse();

      breakpointState.next({
        matches: true,
        breakpoints: { '(min-width: 720.01px)': true }
      });
      fixture.detectChanges();
      expect(query('delete-expense-button')).not.toBeNull();
      expect(swipeRows()[0].disabled).toBeTrue();
    });

    it('should close an open swipe row when the viewport becomes wide', () => {
      breakpointState.next({
        matches: false,
        breakpoints: { '(min-width: 720.01px)': false }
      });
      renderExpenses(makeExpense());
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
      userProjectSubject.next({
        role: 'Viewer',
        project: { id: 'project-1', name: 'Project One' }
      });
      fixture.detectChanges();
      renderExpenses(makeExpense());

      expect(query('delete-expense-button')).toBeNull();
      expect(swipeRows().every(row => row.disabled)).toBeTrue();
    });

    it('should show item and refund delete buttons on wide screens', () => {
      const item = makeItem();
      const refund = makeRefund();
      item.refunds = [refund];
      item.refundedAmount = 30;
      item.netAmount = -10;
      const expense = makeExpense({ items: [item], refunds: [refund], refundedAmount: 30, netAmount: 70 });
      renderExpenses(expense);
      component.toggleExpand(expense.id);
      fixture.detectChanges();
      query('item-refund-toggle-item-1')?.click();
      fixture.detectChanges();
      openItemActions();

      expect(query('delete-sub-expense-button')).not.toBeNull();
      expect(query('delete-item-refund-button')).not.toBeNull();
      expect(swipeRows().length).toBe(3);
      expect(swipeRows().every(row => row.disabled)).toBeTrue();
    });

    it('should delete an item from the wide-screen item delete button', () => {
      const item = makeItem();
      const expense = makeExpense({ items: [item] });
      renderExpenses(expense);
      component.toggleExpand(expense.id);
      fixture.detectChanges();
      openItemActions();

      query('delete-sub-expense-button')?.click();
      fixture.detectChanges();

      expect(expenseServiceMock.removeItem).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1', 'item-1');
      expect(snackBarMock.open).toHaveBeenCalled();
    });

    it('should delete a refund from the wide-screen refund delete button', () => {
      const refund = makeRefund();
      const expense = makeExpense({ refunds: [refund], refundedAmount: 30, netAmount: 70 });
      renderExpenses(expense);
      component.toggleExpand(expense.id);
      fixture.detectChanges();
      query('expense-refund-toggle-expense-1')?.click();
      fixture.detectChanges();

      query('delete-refund-button')?.click();
      fixture.detectChanges();

      expect(expenseServiceMock.removeRefund).toHaveBeenCalledWith('project-1', 'cat-1', 'expense-1', 'refund-1');
      expect(snackBarMock.open).toHaveBeenCalled();
    });

    it('should keep item and refund swipe-to-delete at 720px or below', () => {
      breakpointState.next({
        matches: false,
        breakpoints: { '(min-width: 720.01px)': false }
      });
      const item = makeItem();
      const refund = makeRefund();
      item.refunds = [refund];
      item.refundedAmount = 30;
      item.netAmount = -10;
      const expense = makeExpense({ items: [item], refunds: [refund], refundedAmount: 30, netAmount: 70 });
      renderExpenses(expense);
      component.toggleExpand(expense.id);
      fixture.detectChanges();
      query('item-refund-toggle-item-1')?.click();
      fixture.detectChanges();
      openItemActions();

      expect(query('delete-sub-expense-button')).toBeNull();
      expect(query('delete-item-refund-button')).toBeNull();
      expect(swipeRows().length).toBe(3);
      expect(swipeRows().every(row => row.disabled)).toBeFalse();
    });

    it('should not show delete buttons or enable swipe for archived categories', () => {
      component.isArchived = true;
      const item = makeItem();
      const refund = makeRefund();
      item.refunds = [refund];
      item.refundedAmount = 30;
      item.netAmount = -10;
      const expense = makeExpense({ items: [item], refunds: [refund], refundedAmount: 30, netAmount: 70 });
      renderExpenses(expense);
      component.toggleExpand(expense.id);
      fixture.detectChanges();
      query('item-refund-toggle-item-1')?.click();
      fixture.detectChanges();
      openItemActions();

      expect(query('delete-expense-button')).toBeNull();
      expect(query('delete-sub-expense-button')).toBeNull();
      expect(query('delete-item-refund-button')).toBeNull();
      expect(swipeRows().every(row => row.disabled)).toBeTrue();
    });

    it('keeps item actions in a single inline panel', () => {
      renderExpenses(makeExpense({ items: [makeItem()] }));
      component.toggleExpand('expense-1');
      fixture.detectChanges();

      const toggle = query('item-actions-toggle-item-1');
      expect(toggle).not.toBeNull();
      expect(toggle?.getAttribute('aria-expanded')).toBe('false');
      expect(toggle?.classList.contains('btn-outline-secondary')).toBeFalse();
      openItemActions();

      expect(query('item-actions-panel-item-1')).not.toBeNull();
      expect(query('item-actions-toggle-item-1')?.getAttribute('aria-expanded')).toBe('true');
      expect(query('item-actions-panel-item-1')?.querySelector('button[name="edit-sub"]')).not.toBeNull();
      expect(query('item-actions-panel-item-1')?.querySelector('button[name="move-sub"]')).not.toBeNull();
      expect(query('item-actions-panel-item-1')?.querySelector('button[name="delete-sub"]')).not.toBeNull();

      openItemActions();
      expect(query('item-actions-panel-item-1')).toBeNull();
      expect(query('item-actions-toggle-item-1')?.getAttribute('aria-expanded')).toBe('false');
    });
  });
});
