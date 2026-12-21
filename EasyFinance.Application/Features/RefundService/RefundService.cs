using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Mappers;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.EntityFrameworkCore;

namespace EasyFinance.Application.Features.RefundService
{
    public class RefundService : IRefundService
    {
        private readonly IUnitOfWork unitOfWork;

        public RefundService(IUnitOfWork unitOfWork)
        {
            this.unitOfWork = unitOfWork;
        }

        public async Task<AppResponse<ICollection<RefundResponseDTO>>> GetAsync(Guid projectId, Guid categoryId, Guid expenseId)
        {
            var expenseResponse = await GetOwnedExpenseAsync(projectId, categoryId, expenseId, trackable: false);
            if (expenseResponse.Failed)
                return AppResponse<ICollection<RefundResponseDTO>>.Error(expenseResponse.Messages);

            var refunds = expenseResponse.Data.Refunds
                .Where(r => !r.IsDeleted)
                .OrderBy(r => r.Date)
                .ThenBy(r => r.CreatedDate)
                .Select(r => r.ToDTO())
                .ToList();

            return AppResponse<ICollection<RefundResponseDTO>>.Success(refunds);
        }

        public async Task<AppResponse<RefundResponseDTO>> CreateAsync(User user, Guid projectId, Guid categoryId, Guid expenseId, RefundRequestDTO refundDto)
        {
            if (refundDto == null)
                return AppResponse<RefundResponseDTO>.Error(code: nameof(refundDto), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(refundDto)));

            if (user == null)
                return AppResponse<RefundResponseDTO>.Error(code: nameof(user), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(user)));

            var expenseResponse = await GetOwnedExpenseAsync(projectId, categoryId, expenseId, trackable: true);
            if (expenseResponse.Failed)
                return AppResponse<RefundResponseDTO>.Error(expenseResponse.Messages);

            var expense = expenseResponse.Data;
            var activeItems = expense.Items.Where(i => !i.IsDeleted).ToList();
            var targetItem = ResolveTargetItem(activeItems, refundDto.ExpenseItemId);
            if (targetItem.Failed)
                return AppResponse<RefundResponseDTO>.Error(targetItem.Messages);

            if (!refundDto.ExpenseItemId.HasValue && expense.HasActiveItems)
                return AppResponse<RefundResponseDTO>.Error(code: nameof(Refund.ExpenseItemId), description: ValidationMessages.RefundRequiresExpenseItem);

            var refund = refundDto.FromDTO(expenseId, targetItem.Data?.Id);
            var creator = expense.CreatedBy != null && expense.CreatedBy.Id == user.Id
                ? expense.CreatedBy
                : user;
            refund.SetCreatedBy(creator);

            var validation = ValidateRefund(refund, expense.Date);
            if (validation.Failed)
                return AppResponse<RefundResponseDTO>.Error(validation.Messages);

            if (targetItem.Data != null)
            {
                if (targetItem.Data.RefundedAmount + refund.Amount > targetItem.Data.Amount)
                    return AppResponse<RefundResponseDTO>.Error(code: nameof(Refund.Amount), description: ValidationMessages.RefundExceedsExpenseItemAmount);
            }
            else if (expense.RefundedAmount + refund.Amount > expense.Amount)
            {
                return AppResponse<RefundResponseDTO>.Error(code: nameof(Refund.Amount), description: ValidationMessages.RefundExceedsExpenseAmount);
            }

            expense.AddRefund(refund);
            var savedRefund = unitOfWork.RefundRepository.InsertOrUpdate(refund);
            if (savedRefund.Failed)
                return AppResponse<RefundResponseDTO>.Error(savedRefund.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse<RefundResponseDTO>.Success(refund.ToDTO());
        }

        public async Task<AppResponse<RefundResponseDTO>> UpdateAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId, JsonPatchDocument<RefundRequestDTO> refundDto)
        {
            if (refundId == Guid.Empty)
                return AppResponse<RefundResponseDTO>.Error(code: nameof(refundId), description: ValidationMessages.InvalidRefundId);

            if (refundDto == null)
                return AppResponse<RefundResponseDTO>.Error(code: nameof(refundDto), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(refundDto)));

            var expenseResponse = await GetOwnedExpenseAsync(projectId, categoryId, expenseId, trackable: true);
            if (expenseResponse.Failed)
                return AppResponse<RefundResponseDTO>.Error(expenseResponse.Messages);

            var expense = expenseResponse.Data;
            var refund = expense.Refunds.FirstOrDefault(r => r.Id == refundId && !r.IsDeleted);
            if (refund == null)
                return AppResponse<RefundResponseDTO>.Error(code: nameof(refundId), description: ValidationMessages.RefundNotFound);

            var targetItem = ResolveTargetItem(expense.Items.Where(i => !i.IsDeleted).ToList(), refund.ExpenseItemId);
            if (targetItem.Failed)
                return AppResponse<RefundResponseDTO>.Error(targetItem.Messages);

            var originalName = refund.Name;
            var originalDate = refund.Date;
            var originalAmount = refund.Amount;
            var dto = refund.ToRequestDTO();
            refundDto.ApplyTo(dto);
            dto.FromDTO(refund);

            var validation = ValidateRefund(refund, expense.Date);
            if (validation.Failed)
            {
                RestoreValues(refund, originalName, originalDate, originalAmount);
                return AppResponse<RefundResponseDTO>.Error(validation.Messages);
            }

            if (targetItem.Data != null)
            {
                var otherItemRefundedAmount = targetItem.Data.Refunds
                    .Where(r => !r.IsDeleted && r.Id != refund.Id)
                    .Sum(r => r.Amount);

                if (otherItemRefundedAmount + refund.Amount > targetItem.Data.Amount)
                {
                    RestoreValues(refund, originalName, originalDate, originalAmount);
                    return AppResponse<RefundResponseDTO>.Error(code: nameof(Refund.Amount), description: ValidationMessages.RefundExceedsExpenseItemAmount);
                }
            }
            else if (expense.Refunds.Where(r => !r.IsDeleted && r.ExpenseItemId == null && r.Id != refund.Id).Sum(r => r.Amount) + refund.Amount > expense.Amount)
            {
                RestoreValues(refund, originalName, originalDate, originalAmount);
                return AppResponse<RefundResponseDTO>.Error(code: nameof(Refund.Amount), description: ValidationMessages.RefundExceedsExpenseAmount);
            }

            var savedRefund = unitOfWork.RefundRepository.InsertOrUpdate(refund);
            if (savedRefund.Failed)
                return AppResponse<RefundResponseDTO>.Error(savedRefund.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse<RefundResponseDTO>.Success(refund.ToDTO());
        }

        public async Task<AppResponse> DeleteAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId)
        {
            if (refundId == Guid.Empty)
                return AppResponse.Error(code: nameof(refundId), description: ValidationMessages.InvalidRefundId);

            var expenseResponse = await GetOwnedExpenseAsync(projectId, categoryId, expenseId, trackable: true);
            if (expenseResponse.Failed)
                return AppResponse.Error(expenseResponse.Messages);

            var refund = expenseResponse.Data.Refunds.FirstOrDefault(r => r.Id == refundId && !r.IsDeleted);
            if (refund == null)
                return AppResponse.Error(code: nameof(refundId), description: ValidationMessages.RefundNotFound);

            refund.SetDeleted();
            var savedRefund = unitOfWork.RefundRepository.InsertOrUpdate(refund);
            if (savedRefund.Failed)
                return AppResponse.Error(savedRefund.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse> RestoreAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId)
        {
            if (refundId == Guid.Empty)
                return AppResponse.Error(code: nameof(refundId), description: ValidationMessages.InvalidRefundId);

            var expenseResponse = await GetOwnedExpenseAsync(projectId, categoryId, expenseId, trackable: true);
            if (expenseResponse.Failed)
                return AppResponse.Error(expenseResponse.Messages);

            var expense = expenseResponse.Data;
            var refund = expense.Refunds.FirstOrDefault(r => r.Id == refundId);
            if (refund == null)
                return AppResponse.Error(code: nameof(refundId), description: ValidationMessages.RefundNotFound);

            if (!refund.IsDeleted)
                return AppResponse.Success();

            if (refund.ExpenseItemId.HasValue)
            {
                var targetItem = ResolveTargetItem(expense.Items.Where(i => !i.IsDeleted).ToList(), refund.ExpenseItemId);
                if (targetItem.Failed || targetItem.Data == null)
                    return AppResponse.Error(targetItem.Messages);

                var validationForItem = ValidateRefund(refund, expense.Date);
                if (validationForItem.Failed)
                    return AppResponse.Error(validationForItem.Messages);

                var otherItemRefundedAmount = targetItem.Data.Refunds
                    .Where(r => !r.IsDeleted && r.Id != refund.Id)
                    .Sum(r => r.Amount);

                if (otherItemRefundedAmount + refund.Amount > targetItem.Data.Amount)
                    return AppResponse.Error(code: nameof(Refund.Amount), description: ValidationMessages.RefundExceedsExpenseItemAmount);
            }
            else
            {
                if (expense.HasActiveItems)
                    return AppResponse.Error(code: nameof(Refund.ExpenseItemId), description: ValidationMessages.RefundRequiresExpenseItem);

                var validation = ValidateRefund(refund, expense.Date);
                if (validation.Failed)
                    return AppResponse.Error(validation.Messages);

                var otherRefundedAmount = expense.Refunds.Where(r => !r.IsDeleted && r.ExpenseItemId == null && r.Id != refund.Id).Sum(r => r.Amount);
                if (otherRefundedAmount + refund.Amount > expense.Amount)
                    return AppResponse.Error(code: nameof(Refund.Amount), description: ValidationMessages.RefundExceedsExpenseAmount);
            }

            refund.SetRestored();
            var savedRefund = unitOfWork.RefundRepository.InsertOrUpdate(refund);
            if (savedRefund.Failed)
                return AppResponse.Error(savedRefund.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse> RemoveLinkAsync(User user)
        {
            var response = AppResponse.Success();

            var refunds = unitOfWork.RefundRepository
                .Trackable()
                .Include(r => r.CreatedBy)
                .Where(refund => refund.CreatedBy.Id == user.Id)
                .ToList();

            foreach (var refund in refunds)
            {
                refund.RemoveUserLink();
                var savedRefund = unitOfWork.RefundRepository.InsertOrUpdate(refund);
                if (savedRefund.Failed)
                    response.AddErrorMessage(savedRefund.Messages);
            }

            await unitOfWork.CommitAsync();

            return response;
        }

        private async Task<AppResponse<Expense>> GetOwnedExpenseAsync(Guid projectId, Guid categoryId, Guid expenseId, bool trackable)
        {
            if (projectId == Guid.Empty)
                return AppResponse<Expense>.Error(code: nameof(projectId), description: ValidationMessages.InvalidProjectId);

            if (categoryId == Guid.Empty)
                return AppResponse<Expense>.Error(code: nameof(categoryId), description: ValidationMessages.InvalidCategoryId);

            if (expenseId == Guid.Empty)
                return AppResponse<Expense>.Error(code: nameof(expenseId), description: ValidationMessages.InvalidExpenseId);

            var expenseBelongsToRoute = await unitOfWork.ProjectRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Where(p => p.Id == projectId)
                .SelectMany(p => p.Categories.Where(c => c.Id == categoryId))
                .SelectMany(c => c.Expenses.Where(e => e.Id == expenseId && !e.IsDeleted))
                .AnyAsync();

            if (!expenseBelongsToRoute)
            {
                var projectExists = await unitOfWork.ProjectRepository
                    .NoTrackable()
                    .IgnoreQueryFilters()
                    .AnyAsync(p => p.Id == projectId);
                if (!projectExists)
                    return AppResponse<Expense>.Error(code: nameof(projectId), description: ValidationMessages.ProjectNotFound);

                var categoryExists = await unitOfWork.ProjectRepository
                    .NoTrackable()
                    .IgnoreQueryFilters()
                    .Where(p => p.Id == projectId)
                    .SelectMany(p => p.Categories)
                    .AnyAsync(c => c.Id == categoryId);
                if (!categoryExists)
                    return AppResponse<Expense>.Error(code: nameof(categoryId), description: ValidationMessages.CategoryNotFound);

                return AppResponse<Expense>.Error(code: nameof(expenseId), description: ValidationMessages.ExpenseNotFound);
            }

            var query = trackable
                ? unitOfWork.ExpenseRepository.Trackable()
                : unitOfWork.ExpenseRepository.NoTrackable();

            var expense = await query
                .IgnoreQueryFilters()
                .Include(e => e.Items.Where(i => !i.IsDeleted))
                    .ThenInclude(i => i.Refunds)
                .Include(e => e.Items.Where(i => !i.IsDeleted))
                    .ThenInclude(i => i.Items.Where(child => !child.IsDeleted))
                .Include(e => e.Refunds)
                .Include(e => e.CreatedBy)
                .FirstOrDefaultAsync(e => e.Id == expenseId && !e.IsDeleted);

            if (expense == null)
                return AppResponse<Expense>.Error(code: nameof(expenseId), description: ValidationMessages.ExpenseNotFound);

            return AppResponse<Expense>.Success(expense);
        }

        private static AppResponse<ExpenseItem> ResolveTargetItem(ICollection<ExpenseItem> activeItems, Guid? expenseItemId)
        {
            if (!expenseItemId.HasValue)
                return AppResponse<ExpenseItem>.Success(null);

            var targetItem = activeItems.FirstOrDefault(i => i.Id == expenseItemId.Value);
            if (targetItem == null)
                return AppResponse<ExpenseItem>.Error(code: nameof(Refund.ExpenseItemId), description: ValidationMessages.RefundTargetItemNotFound);

            if (targetItem.Items.Any(i => !i.IsDeleted))
                return AppResponse<ExpenseItem>.Error(code: nameof(Refund.ExpenseItemId), description: ValidationMessages.ExpenseItemRefundsRequireLeafItem);

            return AppResponse<ExpenseItem>.Success(targetItem);
        }

        private static AppResponse ValidateRefund(Refund refund, DateOnly expenseDate)
        {
            var response = refund.Validate;

            if (refund.Date < expenseDate)
                response.AddErrorMessage(nameof(Refund.Date), ValidationMessages.RefundDateBeforeExpenseDate);

            return response;
        }

        private static void RestoreValues(Refund refund, string name, DateOnly date, decimal amount)
        {
            refund.SetName(name);
            refund.SetDate(date);
            refund.SetAmount(amount);
        }
    }
}
