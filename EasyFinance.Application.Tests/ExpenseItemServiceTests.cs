using System.Text.Json;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Account;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.ExpenseItemService;
using EasyFinance.Application.Features.ExpenseService;
using EasyFinance.Application.Features.RefundService;
using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.AccessControl;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Common.Tests.FinancialProject;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Account;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Moq;

namespace EasyFinance.Application.Tests
{
    [Collection("Sequential")]
    public class ExpenseItemServiceTests : BaseTests
    {
        public ExpenseItemServiceTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task MoveAsync_MoveExpenseItemToAnotherExpense_ShouldMoveExpenseItem()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseItemService = scopedServices.GetRequiredService<IExpenseItemService>();
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            var sourceProject = await unitOfWork.ProjectRepository
                .Trackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.Items)
                .FirstAsync(p => p.Id == this.project1.Id);

            var sourceCategory = sourceProject.Categories.First();
            var sourceExpense = sourceCategory.Expenses.First();
            var expenseItemToMove = sourceExpense.Items.First();
            var targetCategory = new Category(name: "Target category");
            sourceProject.AddCategory(targetCategory);

            var saveProjectResponse = unitOfWork.ProjectRepository.InsertOrUpdate(sourceProject);
            saveProjectResponse.Succeeded.Should().BeTrue();
            await unitOfWork.CommitAsync();

            var targetExpenseResponse = await expenseService.CreateAsync(
                this.user1,
                this.project1.Id,
                targetCategory.Id,
                new ExpenseRequestDTO
                {
                    Name = "Target expense",
                    Date = sourceExpense.Date,
                    Amount = 0,
                    Budget = 0,
                    Items = []
                });

            targetExpenseResponse.Succeeded.Should().BeTrue();

            var moveResponse = await expenseItemService.MoveAsync(
                projectId: this.project1.Id,
                sourceCategoryId: sourceCategory.Id,
                sourceExpenseId: sourceExpense.Id,
                expenseItemId: expenseItemToMove.Id,
                targetCategoryId: targetCategory.Id,
                targetExpenseId: targetExpenseResponse.Data.Id);

            moveResponse.Succeeded.Should().BeTrue();

            var refreshedProject = await unitOfWork.ProjectRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.Items)
                .FirstAsync(p => p.Id == this.project1.Id);

            var refreshedSourceExpense = refreshedProject.Categories
                .SelectMany(c => c.Expenses)
                .First(e => e.Id == sourceExpense.Id);
            var refreshedTargetExpense = refreshedProject.Categories
                .SelectMany(c => c.Expenses)
                .First(e => e.Id == targetExpenseResponse.Data.Id);

            refreshedSourceExpense.Items.Should().NotContain(i => i.Id == expenseItemToMove.Id);
            refreshedTargetExpense.Items.Should().Contain(i => i.Id == expenseItemToMove.Id);
        }

        [Fact]
        public async Task MoveAsync_MoveExpenseItemToDifferentMonthExpense_ShouldFail()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseItemService = scopedServices.GetRequiredService<IExpenseItemService>();
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            var sourceProject = await unitOfWork.ProjectRepository
                .Trackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.Items)
                .FirstAsync(p => p.Id == this.project1.Id);

            var sourceCategory = sourceProject.Categories.First();
            var sourceExpense = sourceCategory.Expenses.First();
            var expenseItemToMove = sourceExpense.Items.First();
            var targetCategory = new Category(name: "Future category");
            sourceProject.AddCategory(targetCategory);

            var saveProjectResponse = unitOfWork.ProjectRepository.InsertOrUpdate(sourceProject);
            saveProjectResponse.Succeeded.Should().BeTrue();
            await unitOfWork.CommitAsync();

            var targetExpenseResponse = await expenseService.CreateAsync(
                this.user1,
                this.project1.Id,
                targetCategory.Id,
                new ExpenseRequestDTO
                {
                    Name = "Future expense",
                    Date = sourceExpense.Date.AddMonths(1),
                    Amount = 0,
                    Budget = 0,
                    Items = []
                });

            targetExpenseResponse.Succeeded.Should().BeTrue();

            var moveResponse = await expenseItemService.MoveAsync(
                projectId: this.project1.Id,
                sourceCategoryId: sourceCategory.Id,
                sourceExpenseId: sourceExpense.Id,
                expenseItemId: expenseItemToMove.Id,
                targetCategoryId: targetCategory.Id,
                targetExpenseId: targetExpenseResponse.Data.Id);

            moveResponse.Failed.Should().BeTrue();
            moveResponse.Messages.Should().Contain(message =>
                message.Description == ValidationMessages.CantAddExpenseItemWithDifferentYearOrMonthFromExpense);

            var refreshedProject = await unitOfWork.ProjectRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.Items)
                .FirstAsync(p => p.Id == this.project1.Id);

            var refreshedSourceExpense = refreshedProject.Categories
                .SelectMany(c => c.Expenses)
                .First(e => e.Id == sourceExpense.Id);
            var refreshedTargetExpense = refreshedProject.Categories
                .SelectMany(c => c.Expenses)
                .First(e => e.Id == targetExpenseResponse.Data.Id);

            refreshedSourceExpense.Items.Should().Contain(i => i.Id == expenseItemToMove.Id);
            refreshedTargetExpense.Items.Should().NotContain(i => i.Id == expenseItemToMove.Id);
        }

        [Fact]
        public async Task MoveAsync_MovedItemCausesTargetToExceedBudget_SendsNotification()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseItemService = scopedServices.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            var project = new ProjectBuilder().AddName("Budget Move Project").Build();
            unitOfWork.ProjectRepository.InsertOrUpdate(project);

            var sourceCategory = new CategoryBuilder().AddName("Source Category").Build();
            project.AddCategory(sourceCategory);
            unitOfWork.CategoryRepository.InsertOrUpdate(sourceCategory);

            var targetCategory = new CategoryBuilder().AddName("Target Category").Build();
            project.AddCategory(targetCategory);
            unitOfWork.CategoryRepository.InsertOrUpdate(targetCategory);

            var itemDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));

            var itemToMove = new ExpenseItemBuilder()
                .AddName("Move Item")
                .AddAmount(85)
                .AddDate(itemDate)
                .AddCreatedBy(this.user1)
                .Build();

            var sourceExpense = new ExpenseBuilder()
                .AddName("Source Expense")
                .AddCreatedBy(this.user1)
                .AddAmount(0)
                .AddDate(itemDate)
                .Build();
            sourceExpense.AddItem(itemToMove);
            sourceCategory.AddExpense(sourceExpense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(sourceExpense);

            var existingTargetItem = new ExpenseItemBuilder()
                .AddName("Existing Item")
                .AddAmount(20)
                .AddDate(itemDate)
                .AddCreatedBy(this.user1)
                .Build();

            var targetExpenseName = "Target Budget Expense";
            var targetExpense = new ExpenseBuilder()
                .AddName(targetExpenseName)
                .AddCreatedBy(this.user1)
                .AddAmount(0)
                .AddDate(itemDate)
                .Build();
            targetExpense.SetBudget(100);
            targetExpense.AddItem(existingTargetItem);
            targetCategory.AddExpense(targetExpense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(targetExpense);

            unitOfWork.UserProjectRepository.InsertOrUpdate(
                new UserProjectBuilder().AddProject(project).AddUser(this.user1).AddAccepted().Build());

            await unitOfWork.CommitAsync();

            notificationServiceMock.Invocations.Clear();

            var moveResponse = await expenseItemService.MoveAsync(
                projectId: project.Id,
                sourceCategoryId: sourceCategory.Id,
                sourceExpenseId: sourceExpense.Id,
                expenseItemId: itemToMove.Id,
                targetCategoryId: targetCategory.Id,
                targetExpenseId: targetExpense.Id);

            moveResponse.Succeeded.Should().BeTrue();

            var expectedMetadata = JsonSerializer.Serialize(new { expenseName = targetExpenseName, projectName = "Budget Move Project" });
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_OVERFLOW" &&
                r.Metadata == expectedMetadata)), Times.AtLeastOnce());
        }

        [Fact]
        public async Task RemoveLinkAsync_RemoveUserSoleAdmin_ShouldRemoveLinkWithCreatedBy()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseItemService = scopedServices.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var userManager = scopedServices.GetRequiredService<UserManager<User>>();

            // Arrange
            // Act
            await expenseItemService.RemoveLinkAsync(this.user1);

            // Assert
            var project = unitOfWork.ProjectRepository.NoTrackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.Items)
                            .ThenInclude(e => e.CreatedBy)
                .First(p => p.Id == this.project3.Id);

            project.Categories.First().Expenses.First().Items.First().CreatedBy.Id.Should().BeEmpty();
            project.Categories.First().Expenses.First().Items.First().CreatorName.Should().NotBeNullOrEmpty();
        }

        [Fact]
        public async Task RemoveLinkAsync_RemoveOnlyViewerUser_ShouldRemoveLinkWithCreatedBy()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseItemService = scopedServices.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Arrange
            // Act
            await expenseItemService.RemoveLinkAsync(this.user3);

            // Assert
            var project = unitOfWork.ProjectRepository.NoTrackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.Items)
                            .ThenInclude(e => e.CreatedBy)
                .First(p => p.Id == this.project1.Id);

            project.Categories.First().Expenses.First().Items.First().CreatedBy.Id.Should().BeEmpty();
            project.Categories.First().Expenses.First().Items.First().CreatorName.Should().NotBeNullOrEmpty();
        }

        [Fact]
        public async Task RemoveLinkAsync_RemoveNotSoleAdminUser_ShouldRemoveLinkWithCreatedBy()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseItemService = scopedServices.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Arrange
            // Act
            await expenseItemService.RemoveLinkAsync(this.user2);

            // Assert
            var project = unitOfWork.ProjectRepository.NoTrackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.Items)
                            .ThenInclude(e => e.CreatedBy)
                .First(p => p.Id == this.project2.Id);

            project.Categories.First().Expenses.First().Items.First().CreatedBy.Id.Should().BeEmpty();
            project.Categories.First().Expenses.First().Items.First().CreatorName.Should().NotBeNullOrEmpty();
        }

        [Fact]
        public async Task DeleteAsync_ItemWithRefunds_ShouldDeleteItsRefundsWithIt()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedItemisedExpenseAsync([80m, 20m], refundAmount: 80m);

            var response = await itemService.DeleteAsync(seeded.ItemIds[0]);

            response.Succeeded.Should().BeTrue();
            var item = await unitOfWork.ExpenseItemRepository.NoTrackable().IgnoreQueryFilters().SingleAsync(i => i.Id == seeded.ItemIds[0]);
            item.IsDeleted.Should().BeTrue();
            var expense = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.Amount.Should().Be(20m);
            expense.RefundedAmount.Should().Be(0m);
            expense.NetAmount.Should().Be(20m);
        }

        [Fact]
        public async Task DeleteAsync_WhenRemainingAmountStillCoversRefunds_ShouldSucceed()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedItemisedExpenseAsync([60m, 40m], refundAmount: 50m);

            var response = await itemService.DeleteAsync(seeded.ItemIds[1]);

            response.Succeeded.Should().BeTrue();
            var item = await unitOfWork.ExpenseItemRepository.NoTrackable().IgnoreQueryFilters().SingleAsync(i => i.Id == seeded.ItemIds[1]);
            item.IsDeleted.Should().BeTrue();
            var expense = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.Amount.Should().Be(60m);
            expense.NetAmount.Should().Be(10m);
        }

        [Fact]
        public async Task MoveAsync_MovingARefundedItem_ShouldMoveItsRefundsToTheTarget()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedItemisedExpenseAsync([60m, 40m], refundAmount: 50m);
            var targetExpenseId = await this.SeedEmptyExpenseAsync(scope.ServiceProvider, seeded.CategoryId, seeded.ExpenseDate);

            var response = await itemService.MoveAsync(
                seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, seeded.ItemIds[0],
                seeded.CategoryId, targetExpenseId);

            response.Succeeded.Should().BeTrue();
            var source = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == seeded.ExpenseId);
            source.Items.Should().NotContain(i => i.Id == seeded.ItemIds[0]);
            source.RefundedAmount.Should().Be(0m);
            source.NetAmount.Should().Be(40m);
            var target = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).SingleAsync(e => e.Id == targetExpenseId);
            target.Items.Should().ContainSingle(i => i.Id == seeded.ItemIds[0]);
            target.RefundedAmount.Should().Be(50m);
            target.NetAmount.Should().Be(10m);
        }

        [Fact]
        public async Task MoveAsync_WhenRemainingSourceAmountStillCoversRefunds_ShouldSucceed()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedItemisedExpenseAsync([60m, 40m], refundAmount: 50m);
            var targetExpenseId = await this.SeedEmptyExpenseAsync(scope.ServiceProvider, seeded.CategoryId, seeded.ExpenseDate);

            var response = await itemService.MoveAsync(
                seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, seeded.ItemIds[1],
                seeded.CategoryId, targetExpenseId);

            response.Succeeded.Should().BeTrue();
            var source = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == seeded.ExpenseId);
            source.Items.Should().NotContain(i => i.Id == seeded.ItemIds[1]);
            source.Amount.Should().Be(60m);
            source.NetAmount.Should().Be(10m);
            var target = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).SingleAsync(e => e.Id == targetExpenseId);
            target.Items.Should().ContainSingle(i => i.Id == seeded.ItemIds[1]);
        }

        [Fact]
        public async Task MoveAsync_BudgetAlertUsesNetAmount()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedItemisedExpenseAsync([40m], refundAmount: 0m);
            var targetExpenseId = await this.SeedEmptyExpenseAsync(scope.ServiceProvider, seeded.CategoryId, seeded.ExpenseDate);
            var target = await unitOfWork.ExpenseRepository.Trackable().Include(e => e.Items).SingleAsync(e => e.Id == targetExpenseId);
            target.SetBudget(100);
            target.SetItems(new List<ExpenseItem>
            {
                new ExpenseItemBuilder().AddName("Existing").AddDate(seeded.ExpenseDate).AddCreatedBy(this.user1).AddAmount(60m).Build()
            });
            await unitOfWork.CommitAsync();
            var targetItemId = await unitOfWork.ExpenseRepository.NoTrackable()
                .Where(e => e.Id == targetExpenseId)
                .SelectMany(e => e.Items)
                .Select(e => e.Id)
                .SingleAsync();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, targetExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m, ExpenseItemId = targetItemId })).Succeeded.Should().BeTrue();
            notificationServiceMock.Invocations.Clear();

            var response = await itemService.MoveAsync(
                seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, seeded.ItemIds[0],
                seeded.CategoryId, targetExpenseId);

            response.Succeeded.Should().BeTrue();
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.IsAny<NotificationRequestDTO>()), Times.Never());
        }

        [Fact]
        public async Task MoveAsync_IntoADirectExpenseWithRefunds_ShouldAttachThoseRefundsToItsGeneratedItem()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedItemisedExpenseAsync([20m, 80m], refundAmount: 0m);
            var targetExpenseId = await this.SeedEmptyExpenseAsync(scope.ServiceProvider, seeded.CategoryId, seeded.ExpenseDate, amount: 100m);
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, targetExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m })).Succeeded.Should().BeTrue();

            var response = await itemService.MoveAsync(
                seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, seeded.ItemIds[0],
                seeded.CategoryId, targetExpenseId);

            response.Succeeded.Should().BeTrue();
            var source = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == seeded.ExpenseId);
            source.Items.Should().NotContain(i => i.Id == seeded.ItemIds[0]);
            source.Amount.Should().Be(80m);
            var target = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == targetExpenseId);
            var generatedItem = target.Items.Single(i => i.Amount == 100m);
            generatedItem.Name.Should().Be("Target Expense");
            generatedItem.Refunds.Should().ContainSingle(r => r.Amount == 30m);
            target.Amount.Should().Be(120m);
            target.RefundedAmount.Should().Be(30m);
            target.NetAmount.Should().Be(90m);
        }

        [Fact]
        public async Task RestoreAsync_AfterDirectRefundsWereAdded_ShouldAttachThemToTheGeneratedItem()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedItemisedExpenseAsync([60m, 40m], refundAmount: 0m, storedAmount: 100m);
            (await itemService.DeleteAsync(seeded.ItemIds[0])).Succeeded.Should().BeTrue();
            (await itemService.DeleteAsync(seeded.ItemIds[1])).Succeeded.Should().BeTrue();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 100m })).Succeeded.Should().BeTrue();

            var response = await itemService.RestoreAsync(seeded.ItemIds[1]);

            response.Succeeded.Should().BeTrue();
            var item = await unitOfWork.ExpenseItemRepository.NoTrackable().IgnoreQueryFilters().SingleAsync(i => i.Id == seeded.ItemIds[1]);
            item.IsDeleted.Should().BeFalse();
            var expense = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.Amount.Should().Be(140m);
            expense.RefundedAmount.Should().Be(100m);
            expense.NetAmount.Should().Be(40m);
            expense.Refunds.Should().ContainSingle(r => r.Amount == 100m && r.ExpenseItemId != null);
        }

        [Fact]
        public async Task DeleteAsync_WhenRemovingLastItemLeavesStoredAmountCoveringRefunds_ShouldSucceed()
        {
            using var scope = this.serviceProvider.CreateScope();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var seeded = await this.SeedItemisedExpenseAsync([60m, 40m], refundAmount: 30m, storedAmount: 100m);

            (await itemService.DeleteAsync(seeded.ItemIds[0])).Succeeded.Should().BeTrue();
            var response = await itemService.DeleteAsync(seeded.ItemIds[1]);

            response.Succeeded.Should().BeTrue();
            using var verifyScope = this.serviceProvider.CreateScope();
            var unitOfWork = verifyScope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var expense = await unitOfWork.ExpenseRepository.NoTrackable().Include(e => e.Items).Include(e => e.Refunds).SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.Items.Should().BeEmpty();
            expense.Amount.Should().Be(100m);
            expense.RefundedAmount.Should().Be(0m);
        }

        private async Task<(Guid ProjectId, Guid CategoryId, Guid ExpenseId, DateOnly ExpenseDate, Guid[] ItemIds)> SeedItemisedExpenseAsync(decimal[] itemAmounts, decimal refundAmount, decimal storedAmount = 0m)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var project = await unitOfWork.ProjectRepository.Trackable()
                .Include(p => p.Categories)
                .FirstAsync(p => p.Id == this.project1.Id);
            var category = new CategoryBuilder().AddName($"Item Category {Guid.NewGuid():N}").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);
            var date = SystemClock.TodayDate.AddDays(-1);
            var expense = new ExpenseBuilder().AddName("Itemised Expense").AddDate(date).AddCreatedBy(this.user1).AddAmount(storedAmount).Build();
            var items = itemAmounts.Select(amount => new ExpenseItemBuilder()
                .AddName($"Item {amount}")
                .AddDate(date)
                .AddCreatedBy(this.user1)
                .AddAmount(amount)
                .Build()).ToList();
            expense.SetItems(items);
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            await unitOfWork.CommitAsync();

            if (refundAmount > 0)
            {
                var refundResponse = await refundService.CreateAsync(this.user1, project.Id, category.Id, expense.Id,
                    new RefundRequestDTO
                    {
                        Name = "Refund",
                        Date = SystemClock.TodayDate,
                        Amount = refundAmount,
                        ExpenseItemId = items[0].Id
                    });
                refundResponse.Succeeded.Should().BeTrue();
            }

            return (project.Id, category.Id, expense.Id, date, items.Select(i => i.Id).ToArray());
        }

        private async Task<Guid> SeedEmptyExpenseAsync(IServiceProvider scopedServices, Guid categoryId, DateOnly date, decimal amount = 0m)
        {
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var category = await unitOfWork.CategoryRepository.Trackable()
                .Include(c => c.Expenses)
                .SingleAsync(c => c.Id == categoryId);
            var expense = new ExpenseBuilder().AddName("Target Expense").AddDate(date).AddCreatedBy(this.user1).AddAmount(amount).Build();
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            await unitOfWork.CommitAsync();
            return expense.Id;
        }
    }
}
