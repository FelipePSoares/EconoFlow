using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.ExpenseService;
using EasyFinance.Application.Features.RefundService;
using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    [Collection("Sequential")]
    public class RefundServiceTests : BaseTests
    {
        public RefundServiceTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task CreateAsync_ValidRefund_ShouldPersistAndReturnRefund()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var response = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "Partial refund", Date = SystemClock.TodayDate, Amount = 30m });

            response.Succeeded.Should().BeTrue();
            response.Data.Id.Should().NotBeEmpty();
            response.Data.Name.Should().Be("Partial refund");
            response.Data.Date.Should().Be(SystemClock.TodayDate);
            response.Data.Amount.Should().Be(30m);

            var refund = await unitOfWork.RefundRepository.NoTrackable()
                .Include(r => r.CreatedBy)
                .SingleAsync(r => r.Id == response.Data.Id);
            refund.ExpenseId.Should().Be(seeded.ExpenseId);
            refund.IsDeleted.Should().BeFalse();
            refund.CreatedBy.Id.Should().Be(this.user1.Id);
            refund.Amount.Should().Be(30m);

            var expense = await unitOfWork.ExpenseRepository.NoTrackable()
                .Include(e => e.Refunds)
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.RefundedAmount.Should().Be(30m);
            expense.NetAmount.Should().Be(70m);
        }

        [Fact]
        public async Task CreateAsync_MultiplePartialRefunds_ShouldAccumulateUpToGrossAmount()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseService = scope.ServiceProvider.GetRequiredService<IExpenseService>();

            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "First", Date = SystemClock.TodayDate, Amount = 40m })).Succeeded.Should().BeTrue();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Second", Date = SystemClock.TodayDate, Amount = 60m })).Succeeded.Should().BeTrue();

            var exceeded = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Too much", Date = SystemClock.TodayDate, Amount = 1m });

            exceeded.Failed.Should().BeTrue();
            exceeded.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundExceedsExpenseAmount);

            var expenseResponse = await expenseService.GetByIdAsync(seeded.ExpenseId);
            expenseResponse.Succeeded.Should().BeTrue();
            expenseResponse.Data.Amount.Should().Be(100m);
            expenseResponse.Data.RefundedAmount.Should().Be(100m);
            expenseResponse.Data.NetAmount.Should().Be(0m);
            expenseResponse.Data.Refunds.Should().HaveCount(2);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(-5)]
        public async Task CreateAsync_NonPositiveAmount_ShouldFail(decimal amount)
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var response = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Invalid", Date = SystemClock.TodayDate, Amount = amount });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m =>
                m.Code == nameof(Refund.Amount) &&
                m.Description == string.Format(ValidationMessages.PropertyCantBeLessOrEqualThanZero, nameof(Refund.Amount)));
            (await CountRefundsAsync(seeded.ExpenseId)).Should().Be(0);
        }

        [Fact]
        public async Task CreateAsync_NameNull_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var response = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = null, Date = SystemClock.TodayDate, Amount = 10m });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m =>
                m.Code == nameof(Refund.Name) &&
                m.Description == string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(Refund.Name)));
        }

        [Theory]
        [InlineData("")]
        public async Task CreateAsync_NameMissing_ShouldFail(string name)
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var response = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = name, Date = SystemClock.TodayDate, Amount = 10m });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m =>
                m.Code == nameof(Refund.Name) &&
                m.Description == string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(Refund.Name)));
        }

        [Fact]
        public async Task CreateAsync_NameTooLong_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var maxLength = PropertyMaxLengths.GetMaxLength(PropertyType.RefundName);

            var response = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = new string('a', maxLength + 1), Date = SystemClock.TodayDate, Amount = 10m });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m =>
                m.Description == string.Format(ValidationMessages.PropertyMaxLength, nameof(Refund.Name), maxLength));
        }

        [Fact]
        public async Task CreateAsync_FutureDate_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var response = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Future", Date = SystemClock.TodayDate.AddDays(1), Amount = 10m });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateInFuture);
            (await CountRefundsAsync(seeded.ExpenseId)).Should().Be(0);
        }

        [Fact]
        public async Task CreateAsync_DateBeforeExpenseDate_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m, daysAgo: 5);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var response = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Too early", Date = SystemClock.TodayDate.AddDays(-6), Amount = 10m });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateBeforeExpenseDate);
            (await CountRefundsAsync(seeded.ExpenseId)).Should().Be(0);
        }

        [Fact]
        public async Task CreateAsync_ExpenseOutsideProjectOrCategoryRoute_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var otherCategoryId = await unitOfWork.CategoryRepository.NoTrackable()
                .Where(c => c.Id != seeded.CategoryId)
                .Select(c => c.Id)
                .FirstAsync();

            var wrongCategory = await refundService.CreateAsync(this.user1, seeded.ProjectId, otherCategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Wrong category", Date = SystemClock.TodayDate, Amount = 10m });
            wrongCategory.Failed.Should().BeTrue();
            wrongCategory.Messages.Should().Contain(m => m.Description == ValidationMessages.CategoryNotFound || m.Description == ValidationMessages.ExpenseNotFound);

            var wrongProject = await refundService.CreateAsync(this.user1, this.project2.Id, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Wrong project", Date = SystemClock.TodayDate, Amount = 10m });
            wrongProject.Failed.Should().BeTrue();
            wrongProject.Messages.Should().Contain(m => m.Description == ValidationMessages.ProjectNotFound || m.Description == ValidationMessages.CategoryNotFound);

            (await CountRefundsAsync(seeded.ExpenseId)).Should().Be(0);
        }

        [Fact]
        public async Task CreateAsync_SoftDeletedExpense_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var expenseService = scope.ServiceProvider.GetRequiredService<IExpenseService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            (await expenseService.DeleteAsync(seeded.ExpenseId)).Succeeded.Should().BeTrue();

            var response = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Hidden expense", Date = SystemClock.TodayDate, Amount = 10m });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.ExpenseNotFound);
        }

        [Fact]
        public async Task GetAsync_ShouldReturnOnlyNonDeletedRefunds()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var first = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Keep", Date = SystemClock.TodayDate, Amount = 20m });
            var second = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Delete", Date = SystemClock.TodayDate, Amount = 30m });
            (await refundService.DeleteAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, second.Data.Id)).Succeeded.Should().BeTrue();

            var response = await refundService.GetAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId);

            response.Succeeded.Should().BeTrue();
            response.Data.Should().ContainSingle();
            response.Data.Single().Id.Should().Be(first.Data.Id);
        }

        [Fact]
        public async Task SoftDeletedExpense_RefundsShouldBeUnreachableAndRestoredWithExpense()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseService = scope.ServiceProvider.GetRequiredService<IExpenseService>();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Keep me", Date = SystemClock.TodayDate, Amount = 30m })).Succeeded.Should().BeTrue();

            (await expenseService.DeleteAsync(seeded.ExpenseId)).Succeeded.Should().BeTrue();

            var hidden = await refundService.GetAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId);
            hidden.Failed.Should().BeTrue();
            hidden.Messages.Should().Contain(m => m.Description == ValidationMessages.ExpenseNotFound);
            var createOnDeleted = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Rejected", Date = SystemClock.TodayDate, Amount = 5m });
            createOnDeleted.Failed.Should().BeTrue();

            (await expenseService.RestoreAsync(seeded.ExpenseId)).Succeeded.Should().BeTrue();

            var restored = await refundService.GetAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId);
            restored.Succeeded.Should().BeTrue();
            restored.Data.Should().ContainSingle(r => r.Name == "Keep me" && r.Amount == 30m);
            var expense = await expenseService.GetByIdAsync(seeded.ExpenseId);
            expense.Data.RefundedAmount.Should().Be(30m);
            expense.Data.NetAmount.Should().Be(70m);
        }

        [Fact]
        public async Task UpdateAsync_ShouldChangeNameDateAndAmount()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var created = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Original", Date = SystemClock.TodayDate, Amount = 30m });

            var patch = new JsonPatchDocument<RefundRequestDTO>();
            patch.Replace(r => r.Name, "Updated");
            patch.Replace(r => r.Amount, 55m);
            patch.Replace(r => r.Date, seeded.ExpenseDate);

            var response = await refundService.UpdateAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, created.Data.Id, patch);

            response.Succeeded.Should().BeTrue();
            response.Data.Name.Should().Be("Updated");
            response.Data.Amount.Should().Be(55m);
            response.Data.Date.Should().Be(seeded.ExpenseDate);

            var expense = await GetExpenseAsync(seeded.ExpenseId);
            expense.RefundedAmount.Should().Be(55m);
            expense.NetAmount.Should().Be(45m);
        }

        [Fact]
        public async Task UpdateAsync_ChangingAmountAboveRemainingLimit_ShouldFailAndPersistNothing()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var first = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "First", Date = SystemClock.TodayDate, Amount = 40m });
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Second", Date = SystemClock.TodayDate, Amount = 40m })).Succeeded.Should().BeTrue();

            var patch = new JsonPatchDocument<RefundRequestDTO>();
            patch.Replace(r => r.Amount, 70m);
            var failed = await refundService.UpdateAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, first.Data.Id, patch);

            failed.Failed.Should().BeTrue();
            failed.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundExceedsExpenseAmount);
            (await GetExpenseAsync(seeded.ExpenseId)).RefundedAmount.Should().Be(80m);

            var exactPatch = new JsonPatchDocument<RefundRequestDTO>();
            exactPatch.Replace(r => r.Amount, 60m);
            var succeeded = await refundService.UpdateAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, first.Data.Id, exactPatch);
            succeeded.Succeeded.Should().BeTrue();
            succeeded.Data.Amount.Should().Be(60m);
            (await GetExpenseAsync(seeded.ExpenseId)).RefundedAmount.Should().Be(100m);
        }

        [Fact]
        public async Task UpdateAsync_InvalidDates_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m, daysAgo: 3);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var created = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Original", Date = SystemClock.TodayDate, Amount = 30m });

            var futurePatch = new JsonPatchDocument<RefundRequestDTO>();
            futurePatch.Replace(r => r.Date, SystemClock.TodayDate.AddDays(1));
            (await refundService.UpdateAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, created.Data.Id, futurePatch))
                .Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateInFuture);

            var earlyPatch = new JsonPatchDocument<RefundRequestDTO>();
            earlyPatch.Replace(r => r.Date, seeded.ExpenseDate.AddDays(-1));
            (await refundService.UpdateAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, created.Data.Id, earlyPatch))
                .Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateBeforeExpenseDate);

            (await GetExpenseAsync(seeded.ExpenseId)).Refunds.Single().Amount.Should().Be(30m);
            (await GetExpenseAsync(seeded.ExpenseId)).Refunds.Single().Date.Should().Be(SystemClock.TodayDate);
        }

        [Fact]
        public async Task UpdateAsync_RefundOfAnotherExpense_ShouldReturnNotFound()
        {
            var first = await SeedExpenseAsync(100m);
            var second = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var created = await refundService.CreateAsync(this.user1, first.ProjectId, first.CategoryId, first.ExpenseId,
                new RefundRequestDTO { Name = "Owned", Date = SystemClock.TodayDate, Amount = 10m });

            var patch = new JsonPatchDocument<RefundRequestDTO>();
            patch.Replace(r => r.Name, "Hijacked");
            var response = await refundService.UpdateAsync(second.ProjectId, second.CategoryId, second.ExpenseId, created.Data.Id, patch);

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundNotFound);
            (await GetExpenseAsync(first.ExpenseId)).Refunds.Single().Name.Should().Be("Owned");
        }

        [Fact]
        public async Task DeleteAndRestoreAsync_ShouldSoftDeleteAndRestoreRefund()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var created = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m });

            var deleteResponse = await refundService.DeleteAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, created.Data.Id);
            deleteResponse.Succeeded.Should().BeTrue();

            var deleted = await unitOfWork.RefundRepository.NoTrackable().IgnoreQueryFilters().SingleAsync(r => r.Id == created.Data.Id);
            deleted.IsDeleted.Should().BeTrue();
            (await GetExpenseAsync(seeded.ExpenseId)).RefundedAmount.Should().Be(0m);
            (await refundService.GetAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId)).Data.Should().BeEmpty();

            var restoreResponse = await refundService.RestoreAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, created.Data.Id);
            restoreResponse.Succeeded.Should().BeTrue();

            var restored = await unitOfWork.RefundRepository.NoTrackable().IgnoreQueryFilters().SingleAsync(r => r.Id == created.Data.Id);
            restored.IsDeleted.Should().BeFalse();
            (await GetExpenseAsync(seeded.ExpenseId)).RefundedAmount.Should().Be(30m);
            (await refundService.GetAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId)).Data.Should().ContainSingle();
        }

        [Fact]
        public async Task RestoreAsync_WhenRestoringExceedsExpenseAmount_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseService = scope.ServiceProvider.GetRequiredService<IExpenseService>();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Keep", Date = SystemClock.TodayDate, Amount = 30m })).Succeeded.Should().BeTrue();
            var toRestore = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Later", Date = SystemClock.TodayDate, Amount = 70m });
            (await refundService.DeleteAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, toRestore.Data.Id)).Succeeded.Should().BeTrue();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Replace(e => e.Amount, 50m);
            (await expenseService.UpdateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, patch)).Succeeded.Should().BeTrue();

            var response = await refundService.RestoreAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, toRestore.Data.Id);

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundExceedsExpenseAmount);
            var refund = await GetExpenseAsync(seeded.ExpenseId);
            refund.Refunds.Single(r => r.Id == toRestore.Data.Id).IsDeleted.Should().BeTrue();
            refund.RefundedAmount.Should().Be(30m);
        }

        [Fact]
        public async Task DeleteAsync_WithInvalidRefundId_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            foreach (var id in new[] { Guid.Empty, Guid.NewGuid() })
            {
                var delete = await refundService.DeleteAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, id);
                delete.Failed.Should().BeTrue();
                delete.Messages.Should().Contain(m => m.Description == ValidationMessages.InvalidRefundId || m.Description == ValidationMessages.RefundNotFound);
            }
        }

        [Fact]
        public async Task RemoveLinkAsync_ShouldClearRefundCreatorLinks()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var created = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m });

            var response = await refundService.RemoveLinkAsync(this.user1);

            response.Succeeded.Should().BeTrue();
            var refund = await unitOfWork.RefundRepository.NoTrackable()
                .Include(r => r.CreatedBy)
                .SingleAsync(r => r.Id == created.Data.Id);
            refund.CreatedBy.Id.Should().BeEmpty();
            refund.CreatorName.Should().Be(this.user1.FullName);
        }

        [Fact]
        public async Task RestoreAsync_WhenRefundDateBecomesBeforeExpenseDate_ShouldFailAndPersistNothing()
        {
            var seeded = await SeedExpenseAsync(100m, daysAgo: 2);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseService = scope.ServiceProvider.GetRequiredService<IExpenseService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var refundDate = SystemClock.TodayDate.AddDays(-1);
            var created = await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = refundDate, Amount = 30m });
            created.Succeeded.Should().BeTrue();
            (await refundService.DeleteAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, created.Data.Id)).Succeeded.Should().BeTrue();

            var datePatch = new JsonPatchDocument<ExpenseRequestDTO>();
            datePatch.Replace(e => e.Date, SystemClock.TodayDate);
            (await expenseService.UpdateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, datePatch)).Succeeded.Should().BeTrue();

            var response = await refundService.RestoreAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, created.Data.Id);

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateBeforeExpenseDate);
            var refund = await unitOfWork.RefundRepository.NoTrackable().IgnoreQueryFilters().SingleAsync(r => r.Id == created.Data.Id);
            refund.IsDeleted.Should().BeTrue();
        }

        private async Task<SeededExpense> SeedExpenseAsync(decimal amount, int daysAgo = 1)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var project = await unitOfWork.ProjectRepository.Trackable()
                .Include(p => p.Categories)
                .FirstAsync(p => p.Id == this.project1.Id);
            var category = new CategoryBuilder().AddName($"Refund Category {Guid.NewGuid():N}").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);

            var expenseDate = SystemClock.TodayDate.AddDays(-daysAgo);
            var expense = new ExpenseBuilder()
                .AddName("Refundable expense")
                .AddDate(expenseDate)
                .AddCreatedBy(this.user1)
                .AddAmount(amount)
                .Build();
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);

            await unitOfWork.CommitAsync();
            return new SeededExpense(project.Id, category.Id, expense.Id, expenseDate);
        }

        private async Task<Expense> GetExpenseAsync(Guid expenseId)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            return await unitOfWork.ExpenseRepository.NoTrackable()
                .IgnoreQueryFilters()
                .Include(e => e.Refunds)
                .SingleAsync(e => e.Id == expenseId);
        }

        private async Task<int> CountRefundsAsync(Guid expenseId)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            return await unitOfWork.RefundRepository.NoTrackable()
                .IgnoreQueryFilters()
                .CountAsync(r => r.ExpenseId == expenseId);
        }

        private sealed record SeededExpense(Guid ProjectId, Guid CategoryId, Guid ExpenseId, DateOnly ExpenseDate);
    }
}
