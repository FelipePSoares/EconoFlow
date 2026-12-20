/* eslint-disable @typescript-eslint/no-explicit-any */
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { DeductionsComponent } from './deductions.component';
import { ProjectService } from '../../../core/services/project.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { CurrentDateService } from '../../../core/services/current-date.service';
import { SnackbarComponent } from '../../../core/components/snackbar/snackbar.component';
import { CategoryDto } from '../../category/models/category-dto';
import { ExpenseDto } from '../../expense/models/expense-dto';
import { ExpenseItemDto } from '../../expense/models/expense-item-dto';

describe('DeductionsComponent net expense amounts', () => {
  let component: DeductionsComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DeductionsComponent],
      providers: [
        provideTranslateService(),
        {
          provide: ProjectService,
          useValue: {
            selectedUserProject$: of(undefined),
            getUserProject: () => of({ role: 'Admin', project: { id: 'project-1', name: 'Project One' } })
          }
        },
        { provide: CategoryService, useValue: {} },
        { provide: ExpenseService, useValue: {} },
        { provide: CurrentDateService, useValue: { currentDate: new Date('2026-03-01') } },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        { provide: MatDialog, useValue: {} },
        { provide: SnackbarComponent, useValue: {} },
        { provide: HttpClient, useValue: {} }
      ]
    });

    component = TestBed.createComponent(DeductionsComponent).componentInstance;
    component.projectId = 'project-1';
  });

  it('builds deductible expense entries with the net amount', () => {
    const category = new CategoryDto();
    category.id = 'category-1';
    category.name = 'Living';
    category.expenses = [];

    const expense = new ExpenseDto();
    expense.id = 'expense-1';
    expense.name = 'Deductible expense';
    expense.date = new Date('2026-03-02');
    expense.amount = 120;
    expense.refundedAmount = 20;
    expense.netAmount = 100;
    expense.refunds = [];
    expense.isDeductible = true;
    expense.attachments = [];
    expense.temporaryAttachmentIds = [];
    expense.items = [];

    const item = new ExpenseItemDto();
    item.id = 'item-1';
    item.name = 'Deductible item';
    item.date = new Date('2026-03-03');
    item.amount = 30;
    item.isDeductible = true;
    item.attachments = [];
    item.temporaryAttachmentIds = [];
    item.items = [];
    expense.items = [item];
    category.expenses = [expense];

    const entries = (component as any).buildDeductibleEntries([category]) as { expenseId: string; expenseItemId?: string; amount: number }[];
    const expenseEntry = entries.find(entry => entry.expenseItemId === undefined);
    const itemEntry = entries.find(entry => entry.expenseItemId === 'item-1');
    (component as any).deductibleEntries = entries;

    expect(expenseEntry?.amount).toBe(100);
    expect(itemEntry?.amount).toBe(30);
    expect(component.totalDeductibleAmount).toBe(130);
  });
});
