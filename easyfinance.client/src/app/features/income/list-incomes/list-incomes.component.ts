import { AsyncPipe, CommonModule } from '@angular/common';
import { Component, DestroyRef, Input, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DateAdapter } from '@angular/material/core';
import { MatCardModule } from '@angular/material/card';
import { MatDialogRef } from '@angular/material/dialog';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NavigationEnd, Router, UrlSegment } from '@angular/router';
import { TranslateService, TranslateDirective, TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, filter, map } from 'rxjs';
import { Role } from '../../../core/enums/Role';
import { Plan } from '../../../core/models/plan';
import { CurrentDateService } from '../../../core/services/current-date.service';
import { GlobalService } from '../../../core/services/global.service';
import { IncomeService } from '../../../core/services/income.service';
import { PlanService } from '../../../core/services/plan.service';
import { ProjectService } from '../../../core/services/project.service';
import { CurrencyFormatPipe } from '../../../core/utils/pipes/currency-format.pipe';
import { CurrentDateComponent } from '../../../core/components/current-date/current-date.component';
import { PageModalComponent, PageModalDialogData } from '../../../core/components/page-modal/page-modal.component';
import { ReturnButtonComponent } from '../../../core/components/return-button/return-button.component';
import { SwipeDeleteRowComponent } from '../../../core/components/swipe-delete-row/swipe-delete-row.component';
import { UserProjectDto } from '../../project/models/user-project-dto';
import { AddIncomeComponent } from '../add-income/add-income.component';
import { CompanyInvoicesComponent } from '../company-invoices/company-invoices.component';
import { PlanAllocationDialogComponent } from '../plan-allocation-dialog/plan-allocation-dialog.component';
import { IncomeDto } from '../models/income-dto';
import { Attachment } from '../../../core/models/attachment';

// Matches CSS viewport widths strictly greater than 720px, including fractional widths.
const WIDE_SCREEN_MEDIA_QUERY = '(min-width: 720.01px)';

@Component({
  selector: 'app-list-incomes',
  imports: [
    CommonModule,
    AsyncPipe,
    MatCardModule,
    ReturnButtonComponent,
    CurrentDateComponent,
    CurrencyFormatPipe,
    AddIncomeComponent,
    CompanyInvoicesComponent,
    SwipeDeleteRowComponent,
    MatMenuModule,
    TranslateDirective,
    TranslatePipe
  ],
  templateUrl: './list-incomes.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './list-incomes.component.css'
})
export class ListIncomesComponent implements OnInit {
  private hadModalOutlet = false;
  private incomeService = inject(IncomeService);
  private planService = inject(PlanService);
  private router = inject(Router);
  private globalService = inject(GlobalService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private projectService = inject(ProjectService);
  private translateService = inject(TranslateService);
  private currentDateService = inject(CurrentDateService);
  private dateAdapter = inject(DateAdapter<Date>);
  private destroyRef = inject(DestroyRef);
  private breakpointObserver = inject(BreakpointObserver);

  private incomes = new BehaviorSubject<IncomeDto[]>([]);

  incomes$: Observable<IncomeDto[]> = this.incomes.asObservable();

  isCreatingIncome = false;
  editingIncomeId: string | null = null;
  isWideScreen = false;
  private selectedDate: Date = this.currentDateService.currentDate;
  currentLanguage = this.globalService.currentLanguage;
  userProject!: UserProjectDto;

  @Input({ required: true })
  projectId!: string;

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

        if (this.hadModalOutlet && !hasModalOutlet && this.isCurrentIncomesRoute(event.urlAfterRedirects)) {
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

    this.fillData(this.currentDateService.currentDate);
  }

  fillData(date: Date): void {
    this.selectedDate = date;
    this.incomeService.get(this.projectId, date)
      .pipe(map(incomes => IncomeDto.fromIncomes(incomes)))
      .subscribe({
        next: incomes => this.incomes.next(incomes)
      });
  }

  isCompanyProject(): boolean {
    return this.userProject?.project?.isCompany === true;
  }

  onCompanyInvoicesChanged(): void {
    // Reload only the selected month: a payment received today must never be injected into
    // a month that is not the selected one. The API decides which received date to return.
    this.fillData(this.selectedDate);
  }

  startCreateIncome(): void {
    if (!this.canAddOrEdit()) {
      return;
    }

    this.editingIncomeId = null;
    this.isCreatingIncome = true;
  }

  startEditIncome(income: IncomeDto): void {
    if (!this.canAddOrEdit()) {
      return;
    }

    this.isCreatingIncome = false;
    this.editingIncomeId = income.id;
  }

  cancelIncomeForm(): void {
    this.isCreatingIncome = false;
    this.editingIncomeId = null;
  }

  onIncomeSaved(income?: IncomeDto): void {
    const wasCreating = this.isCreatingIncome;
    this.cancelIncomeForm();
    this.fillData(this.selectedDate);

    if (wasCreating && income) {
      this.checkAndShowPlanAllocation(income);
    }
  }

  isEditingIncome(income: IncomeDto): boolean {
    return this.editingIncomeId === income.id;
  }

  /** Direct download of an income's attachment, so the list does not require opening the editor. */
  getAttachmentDownloadUrl(income: IncomeDto, attachment: Attachment): string {
    return this.incomeService.getAttachmentDownloadUrl(this.projectId, income.id, attachment.id);
  }

  swipeDelete(income: IncomeDto): void {
    const removed = income;
    const currentList = this.incomes.getValue();
    this.incomes.next(currentList.filter(i => i.id !== removed.id));

    this.incomeService.remove(this.projectId, removed.id).subscribe();

    const undoLabel = this.translateService.instant('ButtonUndo');
    const message = this.translateService.instant('UndoDelete');
    const ref = this.snackBar.open(message, undoLabel, { duration: 5000 });

    ref.onAction().subscribe(() => {
      this.incomeService.restore(this.projectId, removed.id).subscribe({
        next: () => this.fillData(this.currentDateService.currentDate)
      });
    });
  }

  updateDate(newDate: Date): void {
    this.cancelIncomeForm();
    this.fillData(newDate);
  }

  previous(): void {
    this.router.navigate(['/projects', this.projectId]);
  }

  canAddOrEdit(): boolean {
    return !!this.userProject && (this.userProject.role === Role.Admin || this.userProject.role === Role.Manager);
  }

  private checkAndShowPlanAllocation(income: IncomeDto): void {
    this.planService.getPlans(this.projectId).subscribe({
      next: (plans: Plan[]) => {
        const activePlans = plans.filter(p => !p.isArchived && p.remaining > 0);
        if (activePlans.length === 0) {
          return;
        }
        this.openPlanAllocationDialog(income, activePlans);
      }
    });
  }

  private openPlanAllocationDialog(income: IncomeDto, plans: Plan[]): void {
    // eslint-disable-next-line prefer-const
    let dialogRef: MatDialogRef<PageModalComponent, boolean>;
    const componentInputs = {
      projectId: this.projectId,
      income,
      plans,
      closeDialog: (allocated: boolean) => dialogRef.close(allocated)
    };

    dialogRef = this.dialog.open<PageModalComponent, PageModalDialogData, boolean>(
      PageModalComponent,
      {
        autoFocus: false,
        width: '500px',
        maxWidth: '95vw',
        data: {
          title: 'PlanAllocationDialogTitle',
          hasCloseButton: true,
          component: PlanAllocationDialogComponent,
          componentInputs
        }
      }
    );
  }

  private hasModalOutlet(url: string): boolean {
    return !!this.router.parseUrl(url).root.children['modal'];
  }

  private isCurrentIncomesRoute(url: string): boolean {
    const primarySegments = this.router.parseUrl(url).root.children['primary']?.segments ?? [];
    const projectIdSegment = this.getSegmentPath(primarySegments, 1);

    return this.getSegmentPath(primarySegments, 0) === 'projects'
      && projectIdSegment === this.projectId
      && this.getSegmentPath(primarySegments, 2) === 'incomes'
      && primarySegments.length === 3;
  }

  private getSegmentPath(segments: UrlSegment[], index: number): string {
    return segments.at(index)?.path ?? '';
  }
}
