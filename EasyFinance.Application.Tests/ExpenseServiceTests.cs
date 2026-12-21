using System.Text.Json;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Account;
using EasyFinance.Application.DTOs.Financial;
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
using FluentAssertions;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.AspNetCore.JsonPatch.Operations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Moq;

namespace EasyFinance.Application.Tests
{
    [Collection("Sequential")]
    public class ExpenseServiceTests : BaseTests
    {
        public ExpenseServiceTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task MoveAsync_MoveExpenseToAnotherCategory_ShouldMoveExpense()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            var sourceProject = await unitOfWork.ProjectRepository
                .Trackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                .FirstAsync(p => p.Id == this.project1.Id);

            var sourceCategory = sourceProject.Categories.First();
            var expenseToMove = sourceCategory.Expenses.First();
            var targetCategory = new Category(name: "Moved category");
            sourceProject.AddCategory(targetCategory);

            var saveProjectResponse = unitOfWork.ProjectRepository.InsertOrUpdate(sourceProject);
            saveProjectResponse.Succeeded.Should().BeTrue();
            await unitOfWork.CommitAsync();

            var moveResponse = await expenseService.MoveAsync(
                projectId: this.project1.Id,
                sourceCategoryId: sourceCategory.Id,
                expenseId: expenseToMove.Id,
                targetCategoryId: targetCategory.Id);

            moveResponse.Succeeded.Should().BeTrue();

            var refreshedProject = await unitOfWork.ProjectRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                .FirstAsync(p => p.Id == this.project1.Id);

            var refreshedSourceCategory = refreshedProject.Categories.First(c => c.Id == sourceCategory.Id);
            var refreshedTargetCategory = refreshedProject.Categories.First(c => c.Id == targetCategory.Id);

            refreshedSourceCategory.Expenses.Should().NotContain(e => e.Id == expenseToMove.Id);
            refreshedTargetCategory.Expenses.Should().Contain(e => e.Id == expenseToMove.Id);
        }

        [Fact]
        public async Task RemoveLinkAsync_RemoveUserSoleAdmin_ShouldRemoveLinkWithCreatedBy()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var userManager = scopedServices.GetRequiredService<UserManager<User>>();

            // Arrange
            // Act
            await expenseService.RemoveLinkAsync(this.user1);

            // Assert
            var project = unitOfWork.ProjectRepository.NoTrackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.CreatedBy)
                .First(p => p.Id == this.project2.Id);

            project.Categories.First().Expenses.First().CreatedBy.Id.Should().BeEmpty();
            project.Categories.First().Expenses.First().CreatorName.Should().NotBeNullOrEmpty();
        }

        [Fact]
        public async Task RemoveLinkAsync_RemoveOnlyViewerUser_ShouldRemoveLinkWithCreatedBy()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Arrange
            // Act
            await expenseService.RemoveLinkAsync(this.user3);

            // Assert
            var project = unitOfWork.ProjectRepository.NoTrackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.CreatedBy)
                .First(p => p.Id == this.project3.Id);

            project.Categories.First().Expenses.First().CreatedBy.Id.Should().BeEmpty();
            project.Categories.First().Expenses.First().CreatorName.Should().NotBeNullOrEmpty();
        }

        [Fact]
        public async Task RemoveLinkAsync_RemoveNotSoleAdminUser_ShouldRemoveLinkWithCreatedBy()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Arrange
            // Act
            await expenseService.RemoveLinkAsync(this.user2);

            // Assert
            var project = unitOfWork.ProjectRepository.NoTrackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                        .ThenInclude(e => e.CreatedBy)
                .First(p => p.Id == this.project1.Id);

            project.Categories.First().Expenses.First().CreatedBy.Id.Should().BeEmpty();
            project.Categories.First().Expenses.First().CreatorName.Should().NotBeNullOrEmpty();
        }

        [Fact]
        public async Task CreateAsync_Exceeds100Percent_SendsNotification()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();

            var categoryId = this.project1.Categories.First().Id;
            var expenseDto = new ExpenseRequestDTO
            {
                Name = "Overbudget Expense",
                Amount = 150,
                Budget = 100,
                Date = DateOnly.FromDateTime(DateTime.UtcNow)
            };

            await expenseService.CreateAsync(this.user1, this.project1.Id, categoryId, expenseDto);

            var expectedMetadata = JsonSerializer.Serialize(new { expenseName = "Overbudget Expense", projectName = this.project1.Name });
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_OVERFLOW" &&
                r.Category == NotificationCategory.Finance &&
                r.Metadata == expectedMetadata)), Times.AtLeastOnce());
        }

        [Fact]
        public async Task CreateAsync_Crosses80Percent_SendsNotification()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();

            var categoryId = this.project1.Categories.First().Id;
            var expenseDto = new ExpenseRequestDTO
            {
                Name = "80% Budget Expense",
                Amount = 85,
                Budget = 100,
                Date = DateOnly.FromDateTime(DateTime.UtcNow)
            };

            await expenseService.CreateAsync(this.user1, this.project1.Id, categoryId, expenseDto);

            var expectedMetadata80 = JsonSerializer.Serialize(new { expenseName = "80% Budget Expense", projectName = this.project1.Name });
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_WARNING" &&
                r.Category == NotificationCategory.Finance &&
                r.Metadata == expectedMetadata80)), Times.AtLeastOnce());
        }

        [Fact]
        public async Task UpdateAsync_Crosses80Percent_SendsNotification()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Create a fresh project, category and expense in this scope
            var project = new ProjectBuilder().AddName("Update Project").Build();
            unitOfWork.ProjectRepository.InsertOrUpdate(project);

            var category = new CategoryBuilder().AddName("Update Category").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);

            var expense = new ExpenseBuilder().AddName("Update Expense").AddCreatedBy(this.user1).Build();
            expense.SetItems(new List<ExpenseItem>()); // No items
            expense.SetBudget(100);
            expense.SetAmount(50);
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);

            // Ensure user is linked to project
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project).AddUser(this.user1).AddAccepted().Build());

            await unitOfWork.CommitAsync();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Replace(e => e.Amount, 85); // 85%

            var result = await expenseService.UpdateAsync(this.user1, project.Id, category.Id, expense.Id, patch);
            result.Succeeded.Should().BeTrue();

            var expectedMetadataUpdate = JsonSerializer.Serialize(new { expenseName = "Update Expense", projectName = "Update Project" });
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_WARNING" &&
                r.Metadata == expectedMetadataUpdate)), Times.AtLeastOnce());
        }

        [Fact]
        public async Task UpdateAsync_JumpsTo100Percent_SendsOnlyOverflowNotification()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Create a fresh project, category and expense in this scope
            var project = new ProjectBuilder().AddName("Jump Project").Build();
            unitOfWork.ProjectRepository.InsertOrUpdate(project);

            var category = new CategoryBuilder().AddName("Jump Category").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);

            var expense = new ExpenseBuilder().AddName("Jump Expense").AddCreatedBy(this.user1).Build();
            expense.SetItems(new List<ExpenseItem>()); // No items
            expense.SetBudget(100);
            expense.SetAmount(50);
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);

            // Ensure user is linked to project
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project).AddUser(this.user1).AddAccepted().Build());

            await unitOfWork.CommitAsync();

            notificationServiceMock.Invocations.Clear();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Replace(e => e.Amount, 110); // 110%

            await expenseService.UpdateAsync(this.user1, project.Id, category.Id, expense.Id, patch);

            var expectedMetadataJump = JsonSerializer.Serialize(new { expenseName = "Jump Expense", projectName = "Jump Project" });
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_OVERFLOW" &&
                r.Metadata == expectedMetadataJump)), Times.AtLeastOnce());

            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_WARNING")), Times.Never());
        }

        [Fact]
        public async Task UpdateAsync_AddItem_Crosses80Percent_SendsNotification()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            var expenseName = "Item Add Expense";
            var project = new ProjectBuilder().AddName("Item Add Project").Build();
            unitOfWork.ProjectRepository.InsertOrUpdate(project);

            var category = new CategoryBuilder().AddName("Item Add Category").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);

            var expense = new ExpenseBuilder().AddName(expenseName).AddCreatedBy(this.user1).AddAmount(0).Build();
            expense.SetBudget(100);
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);

            unitOfWork.UserProjectRepository.InsertOrUpdate(
                new UserProjectBuilder().AddProject(project).AddUser(this.user1).AddAccepted().Build());

            await unitOfWork.CommitAsync();

            var itemDate = SystemClock.TodayDate;
            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Operations.Add(new Operation<ExpenseRequestDTO>(
                "add", "/items/-", null,
                new ExpenseItemRequestDTO { Name = "New Item", Amount = 85, Date = itemDate }));

            var result = await expenseService.UpdateAsync(this.user1, project.Id, category.Id, expense.Id, patch);
            result.Succeeded.Should().BeTrue();

            var expectedMetadataItem = JsonSerializer.Serialize(new { expenseName, projectName = "Item Add Project" });
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_WARNING" &&
                r.Metadata == expectedMetadataItem)), Times.AtLeastOnce());
        }

        [Fact]
        public async Task CreateAsync_BudgetIsZero_NoNotification()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();

            var categoryId = this.project1.Categories.First().Id;
            var expenseDto = new ExpenseRequestDTO
            {
                Name = "Zero Budget Expense",
                Amount = 150,
                Budget = 0,
                Date = DateOnly.FromDateTime(DateTime.UtcNow)
            };

            notificationServiceMock.Invocations.Clear();

            await expenseService.CreateAsync(this.user1, this.project1.Id, categoryId, expenseDto);

            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.IsAny<NotificationRequestDTO>()), Times.Never());
        }

        [Fact]
        public async Task GetAsync_WithRefunds_ShouldPopulateRefundedAndNetAmounts()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var refundService = scopedServices.GetRequiredService<IRefundService>();
            var seeded = await this.SeedExpenseAsync(100m, itemised: false);
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m })).Succeeded.Should().BeTrue();

            var response = await expenseService.GetAsync(seeded.CategoryId, SystemClock.TodayDate.AddDays(-2), SystemClock.TodayDate.AddDays(1));

            response.Succeeded.Should().BeTrue();
            var expense = response.Data.Single(e => e.Id == seeded.ExpenseId);
            expense.Amount.Should().Be(100m);
            expense.RefundedAmount.Should().Be(30m);
            expense.NetAmount.Should().Be(70m);
            expense.Refunds.Should().ContainSingle(r => r.Amount == 30m && r.Name == "Refund");
        }

        [Fact]
        public async Task GetByIdAsync_WithRefunds_ShouldPopulateRefundedAndNetAmounts()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var refundService = scopedServices.GetRequiredService<IRefundService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedExpenseAsync(100m, itemised: true);
            var itemId = await unitOfWork.ExpenseRepository.NoTrackable()
                .Where(e => e.Id == seeded.ExpenseId)
                .SelectMany(e => e.Items)
                .Where(i => i.Name == "Item A")
                .Select(i => i.Id)
                .SingleAsync();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 25m, ExpenseItemId = itemId })).Succeeded.Should().BeTrue();

            var response = await expenseService.GetByIdAsync(seeded.ExpenseId);

            response.Succeeded.Should().BeTrue();
            response.Data.Amount.Should().Be(100m);
            response.Data.RefundedAmount.Should().Be(25m);
            response.Data.NetAmount.Should().Be(75m);
            response.Data.Refunds.Should().ContainSingle(r => r.Amount == 25m);
        }

        [Fact]
        public async Task UpdateAsync_AmountBelowRefundedAmount_ShouldFailAndPersistNothing()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var refundService = scopedServices.GetRequiredService<IRefundService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedExpenseAsync(100m, itemised: false);
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 60m })).Succeeded.Should().BeTrue();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Replace(e => e.Amount, 50m);
            var response = await expenseService.UpdateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, patch);

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == EasyFinance.Infrastructure.ValidationMessages.ExpenseAmountCantBeLessThanRefundedAmount);

            var persisted = await unitOfWork.ExpenseRepository.NoTrackable()
                .Include(e => e.Refunds)
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            persisted.Amount.Should().Be(100m);
            persisted.RefundedAmount.Should().Be(60m);
            persisted.Refunds.Should().ContainSingle();

            var validPatch = new JsonPatchDocument<ExpenseRequestDTO>();
            validPatch.Replace(e => e.Amount, 70m);
            var validResponse = await expenseService.UpdateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, validPatch);
            validResponse.Succeeded.Should().BeTrue();
            validResponse.Data.NetAmount.Should().Be(10m);
        }

        [Fact]
        public async Task UpdateAsync_ItemAmountReductionBelowRefundedAmount_ShouldFailAndPersistNothing()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var refundService = scopedServices.GetRequiredService<IRefundService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedExpenseAsync(100m, itemised: true);
            var itemId = await unitOfWork.ExpenseRepository.NoTrackable()
                .Where(e => e.Id == seeded.ExpenseId)
                .SelectMany(e => e.Items)
                .Where(i => i.Name == "Item A")
                .Select(i => i.Id)
                .SingleAsync();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 50m, ExpenseItemId = itemId })).Succeeded.Should().BeTrue();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Operations.Add(new Operation<ExpenseRequestDTO>("replace", "/items/0/amount", null, 5m));
            var response = await expenseService.UpdateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, patch);

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m =>
                m.Description == EasyFinance.Infrastructure.ValidationMessages.ExpenseItemAmountCantBeLessThanRefundedAmount);

            var persisted = await unitOfWork.ExpenseRepository.NoTrackable()
                .Include(e => e.Items)
                .Include(e => e.Refunds)
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            persisted.Amount.Should().Be(100m);
            persisted.RefundedAmount.Should().Be(50m);
        }

        [Fact]
        public async Task UpdateAsync_BudgetAlertUsesNetAmount()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var refundService = scopedServices.GetRequiredService<IRefundService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            var project = new ProjectBuilder().AddName("Net Budget Project").Build();
            unitOfWork.ProjectRepository.InsertOrUpdate(project);
            var category = new CategoryBuilder().AddName("Net Budget Category").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);
            var expense = new ExpenseBuilder().AddName("Net Budget Expense").AddCreatedBy(this.user1).AddAmount(100).Build();
            expense.SetItems(new List<ExpenseItem>());
            expense.SetBudget(100);
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project).AddUser(this.user1).AddAccepted().Build());
            await unitOfWork.CommitAsync();

            (await refundService.CreateAsync(this.user1, project.Id, category.Id, expense.Id,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m })).Succeeded.Should().BeTrue();
            notificationServiceMock.Invocations.Clear();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Replace(e => e.Amount, 110m);
            var result = await expenseService.UpdateAsync(this.user1, project.Id, category.Id, expense.Id, patch);
            result.Succeeded.Should().BeTrue();

            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_WARNING")), Times.AtLeastOnce());
            notificationServiceMock.Verify(n => n.CreateNotificationAsync(It.Is<NotificationRequestDTO>(r =>
                r.CodeMessage == "BUDGET_OVERFLOW")), Times.Never());
        }

        [Fact]
        public async Task UpdateAsync_DateAfterRefundDate_ShouldFailAndPersistNothing()
        {
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var expenseService = scopedServices.GetRequiredService<IExpenseService>();
            var refundService = scopedServices.GetRequiredService<IRefundService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var seeded = await this.SeedExpenseAsync(100m, itemised: false, daysAgo: 2);
            var refundDate = SystemClock.TodayDate.AddDays(-1);
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = refundDate, Amount = 30m })).Succeeded.Should().BeTrue();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Replace(e => e.Date, SystemClock.TodayDate);
            var response = await expenseService.UpdateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, patch);

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == EasyFinance.Infrastructure.ValidationMessages.RefundDateBeforeExpenseDate);
            var persisted = await unitOfWork.ExpenseRepository.NoTrackable()
                .Include(e => e.Refunds)
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            persisted.Date.Should().Be(SystemClock.TodayDate.AddDays(-2));
            persisted.Refunds.Should().ContainSingle(r => r.Date == refundDate && r.Amount == 30m);
        }

        private async Task<(Guid ProjectId, Guid CategoryId, Guid ExpenseId)> SeedExpenseAsync(decimal amount, bool itemised, int daysAgo = 1)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var project = await unitOfWork.ProjectRepository.Trackable()
                .Include(p => p.Categories)
                .FirstAsync(p => p.Id == this.project1.Id);
            var category = new CategoryBuilder().AddName($"Net Category {Guid.NewGuid():N}").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);
            var date = SystemClock.TodayDate.AddDays(-daysAgo);
            var expense = new ExpenseBuilder().AddName("Net Expense").AddDate(date).AddCreatedBy(this.user1).AddAmount(amount).Build();
            if (itemised)
            {
                expense.AddItem(new ExpenseItemBuilder().AddName("Item A").AddDate(date).AddCreatedBy(this.user1).AddAmount(60m).Build());
                expense.AddItem(new ExpenseItemBuilder().AddName("Item B").AddDate(date).AddCreatedBy(this.user1).AddAmount(40m).Build());
            }
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            await unitOfWork.CommitAsync();
            return (project.Id, category.Id, expense.Id);
        }
    }
}
