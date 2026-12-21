using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Account;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.AttachmentService;
using EasyFinance.Application.Features.NotificationService;
using EasyFinance.Application.Mappers;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Account;
using EasyFinance.Domain.Financial;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.AspNetCore.JsonPatch.Operations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace EasyFinance.Application.Features.ExpenseService
{
    public class ExpenseService : IExpenseService
    {
        private readonly IUnitOfWork unitOfWork;
        private readonly IAttachmentService attachmentService;
        private readonly INotificationService notificationService;
        private readonly ILogger<ExpenseService> logger;

        public ExpenseService(
            IUnitOfWork unitOfWork,
            IAttachmentService attachmentService,
            INotificationService notificationService,
            ILogger<ExpenseService> logger)
        {
            this.unitOfWork = unitOfWork;
            this.attachmentService = attachmentService;
            this.notificationService = notificationService;
            this.logger = logger;
        }

        public async Task<AppResponse<IEnumerable<ExpenseResponseDTO>>> GetAsync(Guid categoryId, DateOnly from, DateOnly to)
        {
            if (from >= to)
                return AppResponse<IEnumerable<ExpenseResponseDTO>>.Error(code: nameof(from), description: ValidationMessages.InvalidDate);

            var category = await unitOfWork.CategoryRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Include(p => p.Expenses.Where(e => e.Date >= from && e.Date < to && !e.IsDeleted))
                    .ThenInclude(e => e.Items.Where(i => i.Date >= from && i.Date < to && !i.IsDeleted)
                        .OrderBy(item => item.Date))
                        .ThenInclude(item => item.Attachments)
                .Include(p => p.Expenses.Where(e => e.Date >= from && e.Date < to && !e.IsDeleted))
                    .ThenInclude(e => e.Attachments)
                .Include(p => p.Expenses.Where(e => e.Date >= from && e.Date < to && !e.IsDeleted))
                    .ThenInclude(e => e.Refunds)
                .FirstOrDefaultAsync(p => p.Id == categoryId) ?? throw new KeyNotFoundException(ValidationMessages.CategoryNotFound);

            var expenses = category.Expenses;

            return AppResponse<IEnumerable<ExpenseResponseDTO>>.Success(expenses.ToDTO());
        }

        public async Task<AppResponse<ExpenseResponseDTO>> GetByIdAsync(Guid expenseId)
        {
            var expense = await unitOfWork.ExpenseRepository.NoTrackable()
                .Include(e => e.Items.OrderBy(item => item.Date))
                .ThenInclude(e => e.CreatedBy)
                .Include(e => e.Items)
                .ThenInclude(e => e.Attachments)
                .Include(e => e.Attachments)
                .Include(e => e.CreatedBy)
                .Include(e => e.Refunds)
                .FirstOrDefaultAsync(p => p.Id == expenseId) ?? throw new KeyNotFoundException(ValidationMessages.ExpenseNotFound);

            return AppResponse<ExpenseResponseDTO>.Success(expense.ToDTO());
        }

        public async Task<AppResponse<ExpenseResponseDTO>> CreateAsync(User user, Guid projectId, Guid categoryId, ExpenseRequestDTO expenseDto)
        {
            if (expenseDto == default)
                return AppResponse<ExpenseResponseDTO>.Error(code: nameof(expenseDto), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(expenseDto)));

            if (user == default)
                return AppResponse<ExpenseResponseDTO>.Error(code: nameof(user), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(user)));

            var expense = expenseDto.FromDTO();
            expense.SetCreatedBy(user);

            var category = unitOfWork.CategoryRepository
                .Trackable()
                .Include(p => p.Expenses)
                .ThenInclude(e => e.Items)
                .FirstOrDefault(p => p.Id == categoryId);

            var savedExpense = unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            if (savedExpense.Failed)
                return AppResponse<ExpenseResponseDTO>.Error(savedExpense.Messages);

            category.AddExpense(savedExpense.Data);

            var savedCategory = unitOfWork.CategoryRepository.InsertOrUpdate(category);
            if (savedCategory.Failed)
                return AppResponse<ExpenseResponseDTO>.Error(savedCategory.Messages);

            await unitOfWork.CommitAsync();

            await CheckBudgetAlertsAsync(projectId, expense, 0m);

            if (expenseDto.TemporaryAttachmentIds.Count > 0)
            {
                var attachTemporaryResponse = await this.attachmentService.AttachTemporaryToExpenseAsync(
                    user: user,
                    projectId: projectId,
                    categoryId: categoryId,
                    expenseId: expense.Id,
                    temporaryAttachmentIds: expenseDto.TemporaryAttachmentIds);

                if (attachTemporaryResponse.Failed)
                    return AppResponse<ExpenseResponseDTO>.Error(attachTemporaryResponse.Messages);
            }

            var attachTemporaryItemResponse = await this.AttachTemporaryToExpenseItemsAsync(
                user: user,
                projectId: projectId,
                categoryId: categoryId,
                expenseId: expense.Id,
                expenseItemDtos: expenseDto.Items,
                persistedExpenseItems: expense.Items);

            if (attachTemporaryItemResponse.Failed)
                return AppResponse<ExpenseResponseDTO>.Error(attachTemporaryItemResponse.Messages);

            var persistedExpense = await this.unitOfWork.ExpenseRepository.Trackable()
                .Include(e => e.Items.OrderBy(item => item.Date))
                .Include(e => e.Attachments)
                .Include(e => e.Refunds)
                .FirstOrDefaultAsync(e => e.Id == expense.Id);

            return AppResponse<ExpenseResponseDTO>.Success(persistedExpense.ToDTO());
        }

        public async Task<AppResponse<ExpenseResponseDTO>> UpdateAsync(
           User user,
           Guid projectId,
           Guid categoryId,
           Guid expenseId,
            JsonPatchDocument<ExpenseRequestDTO> expenseDto)
        {
            if (expenseId == default)
                return AppResponse<ExpenseResponseDTO>.Error(code: nameof(expenseId), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(expenseId)));

            var existingExpense = await this.unitOfWork.ExpenseRepository.Trackable()
               .Include(e => e.Items.OrderBy(item => item.Date))
                    .ThenInclude(e => e.CreatedBy)
               .Include(e => e.Items)
                    .ThenInclude(e => e.Attachments)
               .Include(e => e.Attachments)
               .Include(e => e.CreatedBy)
               .Include(e => e.Refunds)
               .FirstOrDefaultAsync(p => p.Id == expenseId);

            if (existingExpense == null)
                return AppResponse<ExpenseResponseDTO>.Error(code: nameof(expenseId), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(expenseId)));

            var deletedDirectRefunds = await unitOfWork.RefundRepository
                .Trackable()
                .IgnoreQueryFilters()
                .Where(r => r.ExpenseId == expenseId && r.ExpenseItemId == null && r.IsDeleted)
                .ToListAsync();

            foreach (var refund in deletedDirectRefunds)
                existingExpense.AddRefund(refund);

            var oldNetAmount = existingExpense.NetAmount;
            var hadActiveItems = existingExpense.HasActiveItems;
            var oldAmount = existingExpense.Amount;
            var oldDate = existingExpense.Date;
            var oldName = existingExpense.Name;
            var wasDeductible = existingExpense.IsDeductible;
            var creator = existingExpense.CreatedBy != null && existingExpense.CreatedBy.Id == user.Id
                ? existingExpense.CreatedBy
                : user;

            var dto = existingExpense.ToRequestDTO();

            expenseDto.ApplyTo(dto);

            ExpenseItemRequestDTO generatedItemDto = null;
            if (!hadActiveItems && dto.Items?.Count > 0 && oldAmount > 0)
            {
                generatedItemDto = new ExpenseItemRequestDTO
                {
                    Name = oldName,
                    Date = oldDate,
                    Amount = oldAmount,
                    IsDeductible = wasDeductible
                };
                dto.Items = new List<ExpenseItemRequestDTO> { generatedItemDto }.Concat(dto.Items).ToList();
            }

            dto.FromDTO(existingExpense);

            var generatedItem = generatedItemDto == null ? null : existingExpense.Items.First();

            if (!existingExpense.HasActiveItems && existingExpense.RefundedAmount > existingExpense.Amount)
                return AppResponse<ExpenseResponseDTO>.Error(code: nameof(Expense.Amount), description: ValidationMessages.ExpenseAmountCantBeLessThanRefundedAmount);

            if (!existingExpense.HasActiveItems && existingExpense.Refunds.Any(r => !r.IsDeleted && r.ExpenseItemId == null && r.Date < existingExpense.Date))
                return AppResponse<ExpenseResponseDTO>.Error(code: nameof(Expense.Date), description: ValidationMessages.RefundDateBeforeExpenseDate);

            foreach (var expenseItem in existingExpense.Items.Where(item => item.Id == default))
            {
                expenseItem.SetCreatedBy(creator);
            }

            var savedExpense = unitOfWork.ExpenseRepository.InsertOrUpdate(existingExpense);
            if (savedExpense.Failed)
                return AppResponse<ExpenseResponseDTO>.Error(savedExpense.Messages);

            if (generatedItem != null)
            {
                existingExpense.ReattachDirectRefundsToItem(generatedItem);
                var validation = existingExpense.Validate;
                if (validation.Failed)
                    return AppResponse<ExpenseResponseDTO>.Error(validation.Messages);
            }

            await unitOfWork.CommitAsync();
            await CheckBudgetAlertsAsync(projectId, existingExpense, oldNetAmount);

            if (dto.TemporaryAttachmentIds.Count > 0)
            {
                var attachTemporaryResponse = await this.attachmentService.AttachTemporaryToExpenseAsync(
                    user: user,
                    projectId: projectId,
                    categoryId: categoryId,
                    expenseId: existingExpense.Id,
                    temporaryAttachmentIds: dto.TemporaryAttachmentIds);

                if (attachTemporaryResponse.Failed)
                    return AppResponse<ExpenseResponseDTO>.Error(attachTemporaryResponse.Messages);
            }

            var attachTemporaryItemResponse = await this.AttachTemporaryToExpenseItemsAsync(
                user: user,
                projectId: projectId,
                categoryId: categoryId,
                expenseId: existingExpense.Id,
                expenseItemDtos: dto.Items,
                persistedExpenseItems: existingExpense.Items);

            if (attachTemporaryItemResponse.Failed)
                return AppResponse<ExpenseResponseDTO>.Error(attachTemporaryItemResponse.Messages);

            var refreshedExpense = await this.unitOfWork.ExpenseRepository.Trackable()
                .Include(e => e.Items.OrderBy(item => item.Date))
                .Include(e => e.Items)
                .ThenInclude(item => item.Attachments)
                .Include(e => e.Attachments)
                .Include(e => e.CreatedBy)
                .Include(e => e.Refunds)
                .FirstOrDefaultAsync(p => p.Id == expenseId);

            return AppResponse<ExpenseResponseDTO>.Success(refreshedExpense.ToDTO());
        }

        public async Task<AppResponse> MoveAsync(
            Guid projectId,
            Guid sourceCategoryId,
            Guid expenseId,
            Guid targetCategoryId)
        {
            if (projectId == Guid.Empty)
                return AppResponse.Error(code: nameof(projectId), description: ValidationMessages.InvalidProjectId);

            if (sourceCategoryId == Guid.Empty)
                return AppResponse.Error(code: nameof(sourceCategoryId), description: ValidationMessages.InvalidCategoryId);

            if (expenseId == Guid.Empty)
                return AppResponse.Error(code: nameof(expenseId), description: ValidationMessages.InvalidExpenseId);

            if (targetCategoryId == Guid.Empty)
                return AppResponse.Error(code: nameof(targetCategoryId), description: ValidationMessages.InvalidCategoryId);

            var project = await this.unitOfWork.ProjectRepository
                .Trackable()
                .IgnoreQueryFilters()
                .Where(p => p.Id == projectId)
                .Include(p => p.Categories.Where(c => c.Id == sourceCategoryId || c.Id == targetCategoryId))
                    .ThenInclude(c => c.Expenses.Where(e => e.Id == expenseId && !e.IsDeleted))
                .FirstOrDefaultAsync();

            if (project == null)
                return AppResponse.Error(code: nameof(projectId), description: ValidationMessages.ProjectNotFound);

            var sourceCategory = project.Categories.FirstOrDefault(c => c.Id == sourceCategoryId);
            if (sourceCategory == null)
                return AppResponse.Error(code: nameof(sourceCategoryId), description: ValidationMessages.CategoryNotFound);

            var targetCategory = project.Categories.FirstOrDefault(c => c.Id == targetCategoryId);
            if (targetCategory == null || targetCategory.IsArchived)
                return AppResponse.Error(code: nameof(targetCategoryId), description: ValidationMessages.CategoryNotFound);

            var expense = sourceCategory.Expenses.FirstOrDefault(e => e.Id == expenseId);
            if (expense == null)
                return AppResponse.Error(code: nameof(expenseId), description: ValidationMessages.ExpenseNotFound);

            if (sourceCategory.Id == targetCategory.Id)
                return AppResponse.Success();

            sourceCategory.Expenses.Remove(expense);
            targetCategory.AddExpense(expense);

            await this.unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse> DeleteAsync(Guid expenseId)
        {
            if (expenseId == Guid.Empty)
                return AppResponse.Error(nameof(expenseId), ValidationMessages.InvalidExpenseId);

            var expense = unitOfWork.ExpenseRepository.Trackable().FirstOrDefault(e => e.Id == expenseId);

            if (expense == null)
            {
                logger.LogWarning("Expense not found for soft deletion!");
                return AppResponse.Success();
            }

            expense.SetDeleted();
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse> RestoreAsync(Guid expenseId)
        {
            if (expenseId == Guid.Empty)
                return AppResponse.Error(nameof(expenseId), ValidationMessages.InvalidExpenseId);

            var expense = unitOfWork.ExpenseRepository
                .Trackable()
                .IgnoreQueryFilters()
                .FirstOrDefault(e => e.Id == expenseId);

            if (expense == null)
                return AppResponse.Success();

            expense.SetRestored();
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        private async Task<AppResponse> AttachTemporaryToExpenseItemsAsync(
            User user,
            Guid projectId,
            Guid categoryId,
            Guid expenseId,
            ICollection<ExpenseItemRequestDTO> expenseItemDtos,
            ICollection<ExpenseItem> persistedExpenseItems)
        {
            if (expenseItemDtos == null || persistedExpenseItems == null)
                return AppResponse.Success();

            var dtoItems = expenseItemDtos.ToList();
            var persistedItems = persistedExpenseItems.ToList();
            var maxIndex = Math.Min(dtoItems.Count, persistedItems.Count);

            for (var index = 0; index < maxIndex; index++)
            {
                var temporaryAttachmentIds = dtoItems[index].TemporaryAttachmentIds;
                if (temporaryAttachmentIds == null || temporaryAttachmentIds.Count == 0)
                    continue;

                var expenseItemId = persistedItems[index].Id;
                if (expenseItemId == Guid.Empty)
                    return AppResponse.Error(nameof(expenseItemDtos), ValidationMessages.InvalidExpenseItemId);

                var attachTemporaryResponse = await this.attachmentService.AttachTemporaryToExpenseItemAsync(
                    user: user,
                    projectId: projectId,
                    categoryId: categoryId,
                    expenseId: expenseId,
                    expenseItemId: expenseItemId,
                    temporaryAttachmentIds: temporaryAttachmentIds);

                if (attachTemporaryResponse.Failed)
                    return attachTemporaryResponse;
            }

            return AppResponse.Success();
        }

        public async Task<AppResponse> RemoveLinkAsync(User user)
        {
            var response = AppResponse.Success();

            var expenses = unitOfWork.ExpenseRepository
                .Trackable()
                .Include(e => e.CreatedBy)
                .Where(expense => expense.CreatedBy.Id == user.Id)
                .ToList();

            foreach (var expense in expenses)
            {
                expense.RemoveUserLink();
                var savedExpense = unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
                if (savedExpense.Failed)
                    response.AddErrorMessage(savedExpense.Messages);
            }

            await unitOfWork.CommitAsync();
            return response;
        }

        private async Task CheckBudgetAlertsAsync(Guid projectId, Expense expense, decimal previousAmount = 0m)
        {
            try
            {
                if (expense.Budget == 0) return;

                decimal previousPercentage = previousAmount / (decimal)expense.Budget * 100m;
                decimal currentPercentage = expense.NetAmount / (decimal)expense.Budget * 100m;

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
