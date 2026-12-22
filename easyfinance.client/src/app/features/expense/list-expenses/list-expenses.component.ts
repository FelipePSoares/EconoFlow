import { AsyncPipe, CommonModule } from '@angular/common';
import { Component, DestroyRef, Input, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatCardModule } from '@angular/material/card';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NavigationEnd, Router, UrlSegment } from '@angular/router';
import { TranslateService, TranslateDirective, TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs/internal/BehaviorSubject';
import { Observable } from 'rxjs/internal/Observable';
import { map } from 'rxjs/internal/operators/map';
import { filter } from 'rxjs';
import { CurrentDateComponent } from '../../../core/components/current-date/current-date.component';
import { ReturnButtonComponent } from '../../../core/components/return-button/return-button.component';
import { SwipeDeleteRowComponent } from '../../../core/components/swipe-delete-row/swipe-delete-row.component';
import { CategoryService } from '../../../core/services/category.service';
import { CurrentDateService } from '../../../core/services/current-date.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GlobalService } from '../../../core/services/global.service';
import { ProjectService } from '../../../core/services/project.service';
import { Role } from '../../../core/enums/Role';
import { BudgetBarComponent } from '../../../core/components/budget-bar/budget-bar.component';
import { CurrencyFormatPipe } from '../../../core/utils/pipes/currency-format.pipe';
import { CategoryDto } from '../../category/models/category-dto';
import { UserProjectDto } from '../../project/models/user-project-dto';
import { AddExpenseComponent } from '../add-expense/add-expense.component';
import { AddExpenseItemComponent } from '../add-expense-item/add-expense-item.component';
import { AddRefundComponent } from '../add-refund/add-refund.component';
import { ExpenseDto } from '../models/expense-dto';
import { ExpenseItemDto } from '../models/expense-item-dto';
import { RefundDto } from '../models/refund-dto';

// Matches CSS viewport widths strictly greater than 720px, including fractional widths.
const WIDE_SCREEN_MEDIA_QUERY = '(min-width: 720.01px)';

@Component({
  selector: 'app-list-expenses',
  imports: [
    CommonModule,
    AsyncPipe,
    CurrentDateComponent,
    ReturnButtonComponent,
    BudgetBarComponent,
    CurrencyFormatPipe,
    AddExpenseComponent,
    AddExpenseItemComponent,
    AddRefundComponent,
    SwipeDeleteRowComponent,
    MatCardModule,
    TranslateDirective,
    TranslatePipe
  ],
  providers: [CurrencyFormatPipe],
  templateUrl: './list-expenses.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './list-expenses.component.css'
})
export class ListExpensesComponent implements OnInit {
  private hadModalOutlet = false;
  private expenseService = inject(ExpenseService);
  private categoryService = inject(CategoryService);
  private router = inject(Router);
  private globalService = inject(GlobalService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private projectService = inject(ProjectService);
  private translateService = inject(TranslateService);
  private currentDateService = inject(CurrentDateService);
  private dateAdapter = inject(DateAdapter<Date>);
  private destroyRef = inject(DestroyRef);
  private currencyFormatPipe = inject(CurrencyFormatPipe);
  private breakpointObserver = inject(BreakpointObserver);

  private expandedExpenses: Set<string> = new Set<string>();
  private expandedRefundDetails: Set<string> = new Set<string>();
  openItemActionsId: string | null = null;

  private expenses: BehaviorSubject<ExpenseDto[]> = new BehaviorSubject<ExpenseDto[]>([]);
  expenses$: Observable<ExpenseDto[]> = this.expenses.asObservable();

  private category: BehaviorSubject<CategoryDto> = new BehaviorSubject<CategoryDto>(new CategoryDto());
  categoryName$: Observable<string> = this.category.asObservable().pipe(map(c => c.isArchived ? c.name + ' (' + this.translateService.instant('Archived') + ')' : c.name));
  categoryIsArchived$: Observable<boolean> = this.category.asObservable().pipe(map(c => c.isArchived));

  userProject!: UserProjectDto;
  isArchived = false;
  currentLanguage = this.globalService.currentLanguage;

  isCreatingExpense = false;
  editingExpenseId: string | null = null;
  movingExpenseId: string | null = null;
  isWideScreen = false;
  creatingSubExpenseParentId: string | null = null;
  editingSubExpense: { parentId: string, subExpenseId: string } | null = null;
  movingSubExpense: { parentId: string, subExpenseId: string } | null = null;
  private creatingRefundParentId: string | null = null;
  private creatingRefundItemId: string | null = null;
  private editingRefund: { expenseId: string, refundId: string, expenseItemId: string | null } | null = null;

  @Input({ required: true })
  projectId!: string;

  @Input({ required: true })
  categoryId!: string;

  ngOnInit(): void {
    this.breakpointObserver
      .observe(WIDE_SCREEN_MEDIA_QUERY)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(state => {
        this.isWideScreen = state.matches;
      });

    this.hadModalOutlet = this.hasModalOutlet(this.router.url);

    this.dateAdapter.setLocale(this.globalService.currentLanguage);
    this.translateService.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {
        this.currentLanguage = event.lang;
        this.dateAdapter.setLocale(event.lang);
      });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(event => {
        const hasModalOutlet = this.hasModalOutlet(event.urlAfterRedirects);

        if (this.hadModalOutlet && !hasModalOutlet && this.isCurrentExpensesRoute(event.urlAfterRedirects)) {
          this.fillData(this.currentDateService.currentDate);
        }

        this.hadModalOutlet = hasModalOutlet;
      });

    this.projectService.selectedUserProject$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(userProject => {
        if (userProject) {
          this.userProject = userProject;
          return;
        }

        this.projectService.getUserProject(this.projectId)
          .subscribe(res => {
            this.projectService.selectUserProject(res);
            this.userProject = res;
          });
      });

    this.categoryService.getById(this.projectId, this.categoryId)
      .pipe(
        map(category => CategoryDto.fromCategory(category)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(res => {
        this.isArchived = res.isArchived;
        this.category.next(res);
      });

    this.fillData(this.currentDateService.currentDate);
  }

  fillData(date: Date) {
    this.expenseService.get(this.projectId, this.categoryId, date)
      .pipe(map(expenses => ExpenseDto.fromExpenses(expenses)))
      .subscribe({
        next: res => {
          this.expenses.next(res);
        }
      });
  }

  previous() {
    this.router.navigate(['/projects', this.projectId, 'expense-overview']);
  }

  updateDate(newDate: Date) {
    this.resetEditionState();
    this.fillData(newDate);
  }

  swipeDeleteExpense(expense: ExpenseDto): void {
    const removed = expense;
    this.expenses.next(this.expenses.getValue().filter(e => e.id !== removed.id));

    this.expenseService.remove(this.projectId, this.categoryId, removed.id).subscribe();

    const undoLabel = this.translateService.instant('ButtonUndo');
    const message = this.translateService.instant('UndoDelete');
    const ref = this.snackBar.open(message, undoLabel, {
      duration: 5000,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
    });

    ref.onAction().subscribe(() => {
      this.expenseService.restore(this.projectId, this.categoryId, removed.id).subscribe({
        next: () => this.fillData(this.currentDateService.currentDate)
      });
    });
  }

  swipeDeleteSubExpense(expense: ExpenseDto, subExpense: ExpenseItemDto): void {
    this.openItemActionsId = null;
    const currentExpenses = this.expenses.getValue().map(e => {
      if (e.id !== expense.id) return e;
      const updated = Object.assign(new ExpenseDto(), e);
      const removedRefundIds = new Set((subExpense.refunds ?? []).map(refund => refund.id));
      updated.items = e.items.filter(i => i.id !== subExpense.id);
      if (updated.items.length > 0) {
        updated.amount = updated.items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
      }
      updated.refunds = (e.refunds ?? []).filter(refund => !removedRefundIds.has(refund.id));
      updated.refundedAmount = updated.refunds.reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
      updated.netAmount = updated.amount - updated.refundedAmount;
      return updated;
    });
    this.expenses.next(currentExpenses);

    this.expenseService.removeItem(this.projectId, this.categoryId, expense.id, subExpense.id).subscribe();

    const undoLabel = this.translateService.instant('ButtonUndo');
    const message = this.translateService.instant('UndoDelete');
    const ref = this.snackBar.open(message, undoLabel, {
      duration: 5000,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
    });

    ref.onAction().subscribe(() => {
      this.expenseService.restoreItem(this.projectId, this.categoryId, expense.id, subExpense.id).subscribe({
        next: () => this.fillData(this.currentDateService.currentDate)
      });
    });
  }

  canAddOrEdit(): boolean {
    return !!this.userProject && (this.userProject.role === Role.Admin || this.userProject.role === Role.Manager);
  }

  canCreateExpense(): boolean {
    return this.canAddOrEdit() && !this.isArchived;
  }

  canAddExpenseItem(): boolean {
    return this.canCreateExpense();
  }

  toggleExpand(expenseId: string) {
    this.openItemActionsId = null;

    if (this.expandedExpenses.has(expenseId)) {
      this.expandedExpenses.delete(expenseId);
    } else {
      this.expandedExpenses.add(expenseId);
    }
  }

  isExpanded(expenseId: string): boolean {
    return this.expandedExpenses.has(expenseId);
  }

  toggleItemActions(itemId: string): void {
    this.openItemActionsId = this.openItemActionsId === itemId ? null : itemId;
  }

  startCreateExpense(): void {
    if (!this.canCreateExpense()) {
      return;
    }

    this.cancelSubExpenseForm();
    this.cancelRefundForm();
    this.movingExpenseId = null;
    this.editingExpenseId = null;
    this.isCreatingExpense = true;
  }

  startEditExpense(expense: ExpenseDto): void {
    if (!this.canCreateExpense()) {
      return;
    }

    this.cancelSubExpenseForm();
    this.cancelRefundForm();
    this.movingExpenseId = null;
    this.isCreatingExpense = false;
    this.editingExpenseId = expense.id;
  }

  startMoveExpense(expense: ExpenseDto): void {
    if (!this.canCreateExpense()) {
      return;
    }

    this.cancelSubExpenseForm();
    this.cancelRefundForm();
    this.isCreatingExpense = false;
    this.editingExpenseId = null;
    this.movingExpenseId = expense.id;
  }

  cancelExpenseForm(): void {
    this.isCreatingExpense = false;
    this.editingExpenseId = null;
    this.movingExpenseId = null;
  }

  onExpenseSaved(): void {
    this.cancelExpenseForm();
    this.fillData(this.currentDateService.currentDate);
  }

  isEditingExpense(expense: ExpenseDto): boolean {
    return this.editingExpenseId === expense.id;
  }

  isMovingExpense(expense: ExpenseDto): boolean {
    return this.movingExpenseId === expense.id;
  }

  startCreateSubExpense(parentExpense: ExpenseDto): void {
    if (!this.canAddExpenseItem()) {
      return;
    }

    this.movingSubExpense = null;
    this.cancelRefundForm();
    this.cancelExpenseForm();
    this.creatingSubExpenseParentId = parentExpense.id;
    this.editingSubExpense = null;
    this.expandedExpenses.add(parentExpense.id);
  }

  startEditSubExpense(parentExpense: ExpenseDto, subExpense: ExpenseItemDto): void {
    if (!this.canAddExpenseItem()) {
      return;
    }

    this.openItemActionsId = null;
    this.movingSubExpense = null;
    this.cancelRefundForm();
    this.cancelExpenseForm();
    this.creatingSubExpenseParentId = null;
    this.editingSubExpense = { parentId: parentExpense.id, subExpenseId: subExpense.id };
    this.expandedExpenses.add(parentExpense.id);
  }

  startMoveSubExpense(parentExpense: ExpenseDto, subExpense: ExpenseItemDto): void {
    if (!this.canAddExpenseItem()) {
      return;
    }

    this.openItemActionsId = null;
    this.cancelExpenseForm();
    this.cancelRefundForm();
    this.creatingSubExpenseParentId = null;
    this.editingSubExpense = null;
    this.movingSubExpense = { parentId: parentExpense.id, subExpenseId: subExpense.id };
    this.expandedExpenses.add(parentExpense.id);
  }

  cancelSubExpenseForm(): void {
    this.creatingSubExpenseParentId = null;
    this.editingSubExpense = null;
    this.movingSubExpense = null;
  }

  onSubExpenseSaved(): void {
    this.cancelSubExpenseForm();
    this.fillData(this.currentDateService.currentDate);
  }

  canManageRefunds(): boolean {
    return this.canCreateExpense();
  }

  hasRefunds(expense: ExpenseDto): boolean {
    return (expense.refunds?.length ?? 0) > 0 || expense.getRefunded() > 0;
  }

  formatCurrency(value: number): string {
    return this.currencyFormatPipe.transform(value) ?? '';
  }

  startCreateRefund(expense: ExpenseDto, expenseItem: ExpenseItemDto | null = null): void {
    if (!this.canManageRefunds()) {
      return;
    }

    this.cancelSubExpenseForm();
    this.cancelExpenseForm();
    this.editingRefund = null;
    this.creatingRefundParentId = expense.id;
    this.creatingRefundItemId = expenseItem?.id ?? null;
    this.expandedExpenses.add(expense.id);
    this.expandRefundDetails(expense, expenseItem);
  }

  startEditRefund(expense: ExpenseDto, refund: RefundDto, expenseItem: ExpenseItemDto | null = null): void {
    if (!this.canManageRefunds()) {
      return;
    }

    this.cancelSubExpenseForm();
    this.cancelExpenseForm();
    this.creatingRefundParentId = null;
    this.creatingRefundItemId = null;
    this.editingRefund = { expenseId: expense.id, refundId: refund.id, expenseItemId: expenseItem?.id ?? null };
    this.expandedExpenses.add(expense.id);
    this.expandRefundDetails(expense, expenseItem);
  }

  cancelRefundForm(): void {
    this.creatingRefundParentId = null;
    this.creatingRefundItemId = null;
    this.editingRefund = null;
  }

  onRefundSaved(): void {
    this.cancelRefundForm();
    this.fillData(this.currentDateService.currentDate);
  }

  isCreatingRefund(expense: ExpenseDto, expenseItem: ExpenseItemDto | null = null): boolean {
    return this.creatingRefundParentId === expense.id
      && this.creatingRefundItemId === (expenseItem?.id ?? null);
  }

  isEditingRefund(expense: ExpenseDto, refund: RefundDto, expenseItem: ExpenseItemDto | null = null): boolean {
    return this.editingRefund?.expenseId === expense.id
      && this.editingRefund?.refundId === refund.id
      && this.editingRefund?.expenseItemId === (expenseItem?.id ?? null);
  }

  hasItemRefunds(expenseItem: ExpenseItemDto): boolean {
    return (expenseItem.refunds?.length ?? 0) > 0 || (expenseItem.refundedAmount ?? 0) > 0;
  }

  isRefundDetailsExpanded(expense: ExpenseDto, expenseItem: ExpenseItemDto | null = null): boolean {
    if (this.isCreatingRefund(expense, expenseItem) || this.isEditingAnyRefund(expense, expenseItem)) {
      return true;
    }

    const hasRefunds = expenseItem ? this.hasItemRefunds(expenseItem) : this.hasRefunds(expense);
    return hasRefunds && this.expandedRefundDetails.has(this.refundDetailsKey(expense.id, expenseItem?.id ?? null));
  }

  toggleRefundDetails(expense: ExpenseDto, expenseItem: ExpenseItemDto | null = null): void {
    const key = this.refundDetailsKey(expense.id, expenseItem?.id ?? null);

    if (!this.expandedRefundDetails.has(key)) {
      this.expandedRefundDetails.add(key);
      return;
    }

    if (this.isCreatingRefund(expense, expenseItem) || this.isEditingAnyRefund(expense, expenseItem)) {
      return;
    }

    this.expandedRefundDetails.delete(key);
  }

  getRefundSummaryKey(refunds: RefundDto[] | undefined): string {
    return (refunds?.length ?? 0) === 1 ? 'RefundSummarySingle' : 'RefundSummaryPlural';
  }

  private refundDetailsKey(expenseId: string, expenseItemId: string | null): string {
    return `${expenseId}:${expenseItemId ?? 'direct'}`;
  }

  private isEditingAnyRefund(expense: ExpenseDto, expenseItem: ExpenseItemDto | null = null): boolean {
    const refunds = (expenseItem ? expenseItem.refunds : expense.refunds) ?? [];
    return refunds.some(refund => this.isEditingRefund(expense, refund, expenseItem));
  }

  private expandRefundDetails(expense: ExpenseDto, expenseItem: ExpenseItemDto | null): void {
    this.expandedRefundDetails.add(this.refundDetailsKey(expense.id, expenseItem?.id ?? null));
  }

  swipeDeleteRefund(expense: ExpenseDto, refund: RefundDto): void {
    const currentExpenses = this.expenses.getValue().map(e => {
      if (e.id !== expense.id) return e;
      const updated = Object.assign(new ExpenseDto(), e);
      updated.refunds = (e.refunds ?? []).filter(r => r.id !== refund.id);
      updated.refundedAmount = updated.refunds.reduce((sum, current) => sum + Number(current.amount || 0), 0);
      updated.netAmount = updated.amount - updated.refundedAmount;
      if (refund.expenseItemId) {
        updated.items = (updated.items ?? []).map(item => {
          if (item.id !== refund.expenseItemId) return item;
          const updatedItem = Object.assign(new ExpenseItemDto(), item);
          updatedItem.refunds = (item.refunds ?? []).filter(r => r.id !== refund.id);
          updatedItem.refundedAmount = updatedItem.refunds.reduce((sum, current) => sum + Number(current.amount || 0), 0);
          updatedItem.netAmount = updatedItem.amount - updatedItem.refundedAmount;
          return updatedItem;
        });
      }
      return updated;
    });
    this.expenses.next(currentExpenses);

    this.expenseService.removeRefund(this.projectId, this.categoryId, expense.id, refund.id).subscribe();

    const undoLabel = this.translateService.instant('ButtonUndo');
    const message = this.translateService.instant('UndoDelete');
    const ref = this.snackBar.open(message, undoLabel, {
      duration: 5000,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
    });

    ref.onAction().subscribe(() => {
      this.expenseService.restoreRefund(this.projectId, this.categoryId, expense.id, refund.id).subscribe({
        next: () => this.fillData(this.currentDateService.currentDate)
      });
    });
  }

  isCreatingSubExpense(expense: ExpenseDto): boolean {
    return this.creatingSubExpenseParentId === expense.id;
  }

  isEditingSubExpense(expense: ExpenseDto, subExpense: ExpenseItemDto): boolean {
    return this.editingSubExpense?.parentId === expense.id && this.editingSubExpense?.subExpenseId === subExpense.id;
  }

  isMovingSubExpense(expense: ExpenseDto, subExpense: ExpenseItemDto): boolean {
    return this.movingSubExpense?.parentId === expense.id && this.movingSubExpense?.subExpenseId === subExpense.id;
  }

  hasDeductibleProof(expense: ExpenseDto): boolean {
    return !!expense.getDeductibleProofAttachment();
  }

  hasDeductibleProofItem(expenseItem: ExpenseItemDto): boolean {
    return !!expenseItem.getDeductibleProofAttachment();
  }

  getDeductibleProofDownloadUrl(expense: ExpenseDto): string | null {
    const attachment = expense.getDeductibleProofAttachment();
    if (!attachment?.id) {
      return null;
    }

    return this.expenseService.getAttachmentDownloadUrl(
      this.projectId,
      this.categoryId,
      expense.id,
      attachment.id
    );
  }

  getDeductibleProofItemDownloadUrl(expense: ExpenseDto, expenseItem: ExpenseItemDto): string | null {
    const attachment = expenseItem.getDeductibleProofAttachment();
    if (!attachment?.id) {
      return null;
    }

    return this.expenseService.getExpenseItemAttachmentDownloadUrl(
      this.projectId,
      this.categoryId,
      expense.id,
      expenseItem.id,
      attachment.id
    );
  }

  private resetEditionState(): void {
    this.cancelExpenseForm();
    this.cancelSubExpenseForm();
    this.cancelRefundForm();
  }

  private hasModalOutlet(url: string): boolean {
    return !!this.router.parseUrl(url).root.children['modal'];
  }

  private isCurrentExpensesRoute(url: string): boolean {
    const primarySegments = this.router.parseUrl(url).root.children['primary']?.segments ?? [];
    const projectIdSegment = this.getSegmentPath(primarySegments, 1);
    const categoryIdSegment = this.getSegmentPath(primarySegments, 3);

    return this.getSegmentPath(primarySegments, 0) === 'projects'
      && projectIdSegment === this.projectId
      && this.getSegmentPath(primarySegments, 2) === 'categories'
      && categoryIdSegment === this.categoryId
      && this.getSegmentPath(primarySegments, 4) === 'expenses'
      && primarySegments.length === 5;
  }

  private getSegmentPath(segments: UrlSegment[], index: number): string {
    return segments.at(index)?.path ?? '';
  }
}
