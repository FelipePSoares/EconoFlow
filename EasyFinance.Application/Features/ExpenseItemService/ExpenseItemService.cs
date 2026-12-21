using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Account;
using EasyFinance.Application.Features.NotificationService;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Account;
using EasyFinance.Domain.Financial;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace EasyFinance.Application.Features.ExpenseItemService
{
    public class ExpenseItemService : IExpenseItemService
    {
        private readonly IUnitOfWork unitOfWork;
        private readonly INotificationService notificationService;
        private readonly ILogger<ExpenseItemService> logger;

        public ExpenseItemService(
            IUnitOfWork unitOfWork,
            INotificationService notificationService,
            ILogger<ExpenseItemService> logger)
        {
            this.unitOfWork = unitOfWork;
            this.notificationService = notificationService;
            this.logger = logger;
        }

        public async Task<AppResponse> MoveAsync(
            Guid projectId,
            Guid sourceCategoryId,
            Guid sourceExpenseId,
            Guid expenseItemId,
            Guid targetCategoryId,
            Guid targetExpenseId)
        {
            if (projectId == Guid.Empty)
                return AppResponse.Error(code: nameof(projectId), description: ValidationMessages.InvalidProjectId);

            if (sourceCategoryId == Guid.Empty)
                return AppResponse.Error(code: nameof(sourceCategoryId), description: ValidationMessages.InvalidCategoryId);

            if (sourceExpenseId == Guid.Empty)
                return AppResponse.Error(code: nameof(sourceExpenseId), description: ValidationMessages.InvalidExpenseId);

            if (expenseItemId == Guid.Empty)
                return AppResponse.Error(code: nameof(expenseItemId), description: ValidationMessages.InvalidExpenseItemId);

            if (targetCategoryId == Guid.Empty)
                return AppResponse.Error(code: nameof(targetCategoryId), description: ValidationMessages.InvalidCategoryId);

            if (targetExpenseId == Guid.Empty)
                return AppResponse.Error(code: nameof(targetExpenseId), description: ValidationMessages.InvalidExpenseId);

            var project = await this.unitOfWork.ProjectRepository
                .Trackable()
                .IgnoreQueryFilters()
                .Where(p => p.Id == projectId)
                .Include(p => p.Categories.Where(c => c.Id == sourceCategoryId || c.Id == targetCategoryId))
                    .ThenInclude(c => c.Expenses.Where(e => e.Id == sourceExpenseId || e.Id == targetExpenseId))
                        .ThenInclude(e => e.Items.Where(item => !item.IsDeleted))
                            .ThenInclude(item => item.Refunds)
                .Include(p => p.Categories.Where(c => c.Id == sourceCategoryId || c.Id == targetCategoryId))
                    .ThenInclude(c => c.Expenses.Where(e => e.Id == sourceExpenseId || e.Id == targetExpenseId))
                        .ThenInclude(e => e.Items.Where(item => !item.IsDeleted))
                            .ThenInclude(item => item.CreatedBy)
                .Include(p => p.Categories.Where(c => c.Id == sourceCategoryId || c.Id == targetCategoryId))
                    .ThenInclude(c => c.Expenses.Where(e => e.Id == sourceExpenseId || e.Id == targetExpenseId))
                        .ThenInclude(e => e.Refunds)
                .Include(p => p.Categories.Where(c => c.Id == sourceCategoryId || c.Id == targetCategoryId))
                    .ThenInclude(c => c.Expenses.Where(e => e.Id == sourceExpenseId || e.Id == targetExpenseId))
                        .ThenInclude(e => e.CreatedBy)
                .FirstOrDefaultAsync();

            if (project == null)
                return AppResponse.Error(code: nameof(projectId), description: ValidationMessages.ProjectNotFound);

            var sourceCategory = project.Categories.FirstOrDefault(c => c.Id == sourceCategoryId);
            if (sourceCategory == null)
                return AppResponse.Error(code: nameof(sourceCategoryId), description: ValidationMessages.CategoryNotFound);

            var targetCategory = project.Categories.FirstOrDefault(c => c.Id == targetCategoryId);
            if (targetCategory == null || targetCategory.IsArchived)
                return AppResponse.Error(code: nameof(targetCategoryId), description: ValidationMessages.CategoryNotFound);

            var sourceExpense = sourceCategory.Expenses.FirstOrDefault(e => e.Id == sourceExpenseId);
            if (sourceExpense == null)
                return AppResponse.Error(code: nameof(sourceExpenseId), description: ValidationMessages.ExpenseNotFound);

            var targetExpense = targetCategory.Expenses.FirstOrDefault(e => e.Id == targetExpenseId);
            if (targetExpense == null)
                return AppResponse.Error(code: nameof(targetExpenseId), description: ValidationMessages.ExpenseNotFound);

            var expenseItem = sourceExpense.Items.FirstOrDefault(item => item.Id == expenseItemId);
            if (expenseItem == null)
                return AppResponse.Error(code: nameof(expenseItemId), description: ValidationMessages.ExpenseItemNotFound);

            if (sourceExpense.Id == targetExpense.Id)
                return AppResponse.Success();

            if (expenseItem.Date.Year != targetExpense.Date.Year || expenseItem.Date.Month != targetExpense.Date.Month)
                return AppResponse.Error(code: nameof(expenseItemId), description: ValidationMessages.CantAddExpenseItemWithDifferentYearOrMonthFromExpense);

            if (expenseItem.Refunds.Any(r => !r.IsDeleted && r.Date < targetExpense.Date))
                return AppResponse.Error(code: nameof(Refund.Date), description: ValidationMessages.RefundDateBeforeExpenseDate);

            var itemAmount = expenseItem.Amount;
            var targetHadActiveItems = targetExpense.HasActiveItems;
            var targetOldAmount = targetExpense.Amount;
            var targetOldDate = targetExpense.Date;
            var targetOldName = targetExpense.Name;
            var targetWasDeductible = targetExpense.IsDeductible;

            sourceExpense.Items.Remove(expenseItem);
            ExpenseItem generatedItem = null;
            if (!targetHadActiveItems && targetOldAmount > 0)
            {
                generatedItem = new ExpenseItem(
                    name: targetOldName,
                    date: targetOldDate,
                    amount: targetOldAmount,
                    createdBy: expenseItem.CreatedBy ?? targetExpense.CreatedBy,
                    isDeductible: targetWasDeductible);
                targetExpense.SetItems(new List<ExpenseItem> { generatedItem }.Concat(targetExpense.Items).ToList());
            }

            targetExpense.AddItem(expenseItem);

            foreach (var refund in expenseItem.Refunds)
                refund.SetExpenseId(targetExpense.Id);

            if (generatedItem != null)
            {
                var savedTarget = this.unitOfWork.ExpenseRepository.InsertOrUpdate(targetExpense);
                if (savedTarget.Failed)
                    return AppResponse.Error(savedTarget.Messages);

                targetExpense.ReattachDirectRefundsToItem(generatedItem);
                var validation = targetExpense.Validate;
                if (validation.Failed)
                    return AppResponse.Error(validation.Messages);
            }

            await this.unitOfWork.CommitAsync();

            await CheckBudgetAlertsAsync(projectId, targetExpenseId, itemAmount);

            return AppResponse.Success();
        }

        public async Task<AppResponse> DeleteAsync(Guid expenseItemId)
        {
            if (expenseItemId == Guid.Empty)
                return AppResponse.Error(code: nameof(expenseItemId), description: ValidationMessages.InvalidExpenseItemId);

            var expense = await unitOfWork.ExpenseRepository
                .Trackable()
                .Include(e => e.Items)
                    .ThenInclude(i => i.Refunds)
                .Include(e => e.Items)
                    .ThenInclude(i => i.CreatedBy)
                .Include(e => e.Refunds)
                .Include(e => e.CreatedBy)
                .FirstOrDefaultAsync(e => e.Items.Any(item => item.Id == expenseItemId));

            if (expense == null)
                return AppResponse.Success();

            var expenseItem = expense.Items.FirstOrDefault(item => item.Id == expenseItemId);
            if (expenseItem == null)
                return AppResponse.Success();

            foreach (var refund in expenseItem.Refunds.Where(r => !r.IsDeleted))
            {
                refund.SetDeletedWithItem();
                unitOfWork.RefundRepository.InsertOrUpdate(refund);
            }
            expenseItem.SetDeleted();
            unitOfWork.ExpenseItemRepository.InsertOrUpdate(expenseItem);
            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse> RestoreAsync(Guid expenseItemId)
        {
            if (expenseItemId == Guid.Empty)
                return AppResponse.Error(code: nameof(expenseItemId), description: ValidationMessages.InvalidExpenseItemId);

            var expense = await unitOfWork.ExpenseRepository
                .Trackable()
                .IgnoreQueryFilters()
                .Include(e => e.Items)
                    .ThenInclude(i => i.Refunds)
                .Include(e => e.Items)
                    .ThenInclude(i => i.CreatedBy)
                .Include(e => e.Refunds)
                .Include(e => e.CreatedBy)
                .FirstOrDefaultAsync(e => e.Items.Any(item => item.Id == expenseItemId));

            if (expense == null)
                return AppResponse.Success();

            var expenseItem = expense.Items.FirstOrDefault(item => item.Id == expenseItemId);
            if (expenseItem == null)
                return AppResponse.Success();

            if (expenseItem.Refunds.Any(r => r.WasDeletedWithItem && r.Date < expense.Date))
                return AppResponse.Error(code: nameof(Refund.Date), description: ValidationMessages.RefundDateBeforeExpenseDate);

            var hadActiveItems = expense.HasActiveItems;
            var oldAmount = expense.Amount;
            var oldDate = expense.Date;
            var oldName = expense.Name;
            var wasDeductible = expense.IsDeductible;
            expenseItem.SetRestored();
            foreach (var refund in expenseItem.Refunds.Where(r => r.WasDeletedWithItem))
                refund.SetRestored();

            ExpenseItem generatedItem = null;
            if (!hadActiveItems && oldAmount > 0)
            {
                generatedItem = new ExpenseItem(
                    name: oldName,
                    date: oldDate,
                    amount: oldAmount,
                    createdBy: expenseItem.CreatedBy ?? expense.CreatedBy,
                    isDeductible: wasDeductible);
                expense.SetItems(new List<ExpenseItem> { generatedItem }.Concat(expense.Items).ToList());
            }

            unitOfWork.ExpenseItemRepository.InsertOrUpdate(expenseItem);

            if (generatedItem != null)
            {
                var savedExpense = unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
                if (savedExpense.Failed)
                    return AppResponse.Error(savedExpense.Messages);

                expense.ReattachDirectRefundsToItem(generatedItem);
                var validation = expense.Validate;
                if (validation.Failed)
                    return AppResponse.Error(validation.Messages);
            }

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse> RemoveLinkAsync(User user)
        {
            var response = AppResponse.Success();

            var expenseItems = unitOfWork.ExpenseItemRepository
                .Trackable()
                .Include(e => e.CreatedBy)
                .Where(expenseItem => expenseItem.CreatedBy.Id == user.Id).ToList();

            foreach (var expenseItem in expenseItems)
            {
                expenseItem.RemoveUserLink();
                var expenseItemSaved = unitOfWork.ExpenseItemRepository.InsertOrUpdate(expenseItem);
                if (expenseItemSaved.Failed)
                    response.AddErrorMessage(expenseItemSaved.Messages);
            }

            await unitOfWork.CommitAsync();

            return response;
        }

        private async Task CheckBudgetAlertsAsync(Guid projectId, Guid expenseId, decimal addedAmount)
        {
            try
            {
                var expense = await unitOfWork.ExpenseRepository
                    .NoTrackable()
                    .Include(e => e.Items)
                    .Include(e => e.Refunds)
                    .FirstOrDefaultAsync(e => e.Id == expenseId);

                if (expense == null || expense.Budget == 0) return;

                decimal currentAmount = expense.NetAmount;
                decimal previousAmount = currentAmount - addedAmount;

                decimal previousPercentage = previousAmount / (decimal)expense.Budget * 100m;
                decimal currentPercentage = currentAmount / (decimal)expense.Budget * 100m;

                bool isOverflow = currentPercentage >= 100m && previousPercentage < 100m;
                bool isWarning = currentPercentage >= 80m && currentPercentage < 100m && previousPercentage < 80m;

                if (!isOverflow && !isWarning) return;

                var users = await unitOfWork.UserProjectRepository
                    .Trackable()
                    .Where(up => up.Project != null && up.Project.Id == projectId && up.Accepted)
                    .Select(up => up.User)
                    .ToListAsync();

                var projectName = await unitOfWork.ProjectRepository
                    .NoTrackable()
                    .Where(p => p.Id == projectId)
                    .Select(p => p.Name)
                    .FirstOrDefaultAsync();

                string messageCode = isOverflow ? "BUDGET_OVERFLOW" : "BUDGET_WARNING";

                foreach (var user in users)
                {
                    await notificationService.CreateNotificationAsync(new NotificationRequestDTO
                    {
                        User = user,
                        Type = NotificationType.Information,
                        CodeMessage = messageCode,
                        Category = NotificationCategory.Finance,
                        LimitNotificationChannels = NotificationChannels.Push | NotificationChannels.InApp | NotificationChannels.WebPush,
                        Metadata = JsonSerializer.Serialize(new { expenseName = expense.Name, projectName = projectName })
                    });
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Error while checking budget alerts for project {ProjectId}.", projectId);
            }
        }
    }
}
