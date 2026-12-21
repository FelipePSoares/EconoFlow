using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.ExpenseItemService;
using EasyFinance.Application.Features.ProjectService;
using EasyFinance.Application.Features.RefundService;
using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    [Collection("Sequential")]
    public class ProjectServiceTests : BaseTests
    {
        public ProjectServiceTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task DeleteOrRemoveLinkAsync_RemoveUserSoleAdmin_ShouldDeleteProjects()
        {
            // Arrange
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var projectService = scopedServices.GetRequiredService<IProjectService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var userManager = scopedServices.GetRequiredService<UserManager<User>>();

            // Act
            await projectService.DeleteOrRemoveLinkAsync(this.user1);

            // Assert
            var projects = unitOfWork.ProjectRepository.NoTrackable().ToList();
            projects.Should().HaveCount(1);
            projects.Last().Should().NotBeNull();
            projects.Last().Id.Should().Be(project3.Id);
        }

        [Fact]
        public async Task DeleteOrRemoveLinkAsync_RemoveOnlyViewerUser_ShouldKeepAllProjects()
        {
            // Arrange
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var projectService = scopedServices.GetRequiredService<IProjectService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Act
            await projectService.DeleteOrRemoveLinkAsync(this.user3);

            // Assert
            var projects = unitOfWork.ProjectRepository.NoTrackable().ToList();
            projects.Should().HaveCount(3);
        }

        [Fact]
        public async Task DeleteOrRemoveLinkAsync_RemoveNotSoleAdminUser_ShouldKeepAllProjects()
        {
            // Arrange
            using var scope = this.serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var projectService = scopedServices.GetRequiredService<IProjectService>();
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();

            // Act
            await projectService.DeleteOrRemoveLinkAsync(this.user2);

            // Assert
            var projects = unitOfWork.ProjectRepository.NoTrackable().ToList();
            projects.Should().HaveCount(3);
        }

        [Fact]
        public async Task GetOverviewSummaryAsync_ShouldUseNetExpenseAmount()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var seeded = await this.SeedExpenseAsync(100m, itemised: false);
            var from = SystemClock.TodayDate.AddDays(-2);
            var to = SystemClock.TodayDate.AddDays(1);
            var before = await projectService.GetOverviewSummaryAsync(this.project1.Id, from, to, 20);
            before.Succeeded.Should().BeTrue();

            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m })).Succeeded.Should().BeTrue();

            var after = await projectService.GetOverviewSummaryAsync(this.project1.Id, from, to, 20);
            after.Succeeded.Should().BeTrue();
            after.Data.TotalExpense.Should().Be(before.Data.TotalExpense - 30m);
        }

        [Fact]
        public async Task GetLatestAsync_NonItemisedExpenseWithRefund_ShouldReturnNetAmount()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var seeded = await this.SeedExpenseAsync(100m, itemised: false);
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m })).Succeeded.Should().BeTrue();

            var result = await projectService.GetLatestAsync(this.project1.Id, 50);

            result.Succeeded.Should().BeTrue();
            var transaction = result.Data.Single(t => t.Id == seeded.ExpenseId);
            transaction.Amount.Should().Be(70m);
            transaction.ParentExpenseName.Should().BeNull();
        }

        [Fact]
        public async Task GetLatestAsync_ItemisedExpenseWithRefunds_ShouldReturnSingleNetExpenseRow()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var seeded = await this.SeedExpenseAsync(0m, itemised: true);
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 30m, ExpenseItemId = seeded.ItemIds[0] })).Succeeded.Should().BeTrue();

            var result = await projectService.GetLatestAsync(this.project1.Id, 50);

            result.Succeeded.Should().BeTrue();
            var transaction = result.Data.Should().ContainSingle(t => t.Id == seeded.ExpenseId).Subject;
            transaction.Amount.Should().Be(70m);
            transaction.ParentExpenseName.Should().BeNull();
            result.Data.Should().NotContain(t => seeded.ItemIds.Contains(t.Id));
        }

        [Fact]
        public async Task GetLatestAsync_ItemisedExpenseWithoutRefunds_ShouldKeepItemRows()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var seeded = await this.SeedExpenseAsync(0m, itemised: true);

            var result = await projectService.GetLatestAsync(this.project1.Id, 50);

            result.Succeeded.Should().BeTrue();
            result.Data.Should().NotContain(t => t.Id == seeded.ExpenseId);
            var itemRows = result.Data.Where(t => seeded.ItemIds.Contains(t.Id)).ToList();
            itemRows.Should().HaveCount(2);
            itemRows.Sum(t => t.Amount).Should().Be(100m);
            itemRows.Should().OnlyContain(t => t.ParentExpenseName == "Itemised Expense");
        }

        [Fact]
        public async Task GetOverviewSummaryAsync_ItemisedExpenseWithDeletedItemAndRefund_ShouldUseActiveItemsNet()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var itemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var seeded = await this.SeedExpenseAsync(0m, itemised: true);
            var from = SystemClock.TodayDate.AddDays(-2);
            var to = SystemClock.TodayDate.AddDays(1);
            var before = await projectService.GetOverviewSummaryAsync(this.project1.Id, from, to, 20);
            before.Succeeded.Should().BeTrue();

            (await itemService.DeleteAsync(seeded.ItemIds[1])).Succeeded.Should().BeTrue();
            (await refundService.CreateAsync(this.user1, seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = 20m, ExpenseItemId = seeded.ItemIds[0] })).Succeeded.Should().BeTrue();

            var after = await projectService.GetOverviewSummaryAsync(this.project1.Id, from, to, 20);

            after.Succeeded.Should().BeTrue();
            after.Data.TotalExpense.Should().Be(before.Data.TotalExpense - 60m);
        }

        private async Task<(Guid ProjectId, Guid CategoryId, Guid ExpenseId, Guid[] ItemIds)> SeedExpenseAsync(decimal amount, bool itemised)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var project = await unitOfWork.ProjectRepository.Trackable()
                .Include(p => p.Categories)
                .FirstAsync(p => p.Id == this.project1.Id);
            var category = new CategoryBuilder().AddName($"Project Category {Guid.NewGuid():N}").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);
            var date = SystemClock.TodayDate.AddDays(-1);
            var expense = new ExpenseBuilder().AddName(itemised ? "Itemised Expense" : "Plain Expense")
                .AddDate(date).AddCreatedBy(this.user1).AddAmount(amount).Build();
            if (itemised)
            {
                expense.AddItem(new ExpenseItemBuilder().AddName("Item A").AddDate(date).AddCreatedBy(this.user1).AddAmount(60m).Build());
                expense.AddItem(new ExpenseItemBuilder().AddName("Item B").AddDate(date).AddCreatedBy(this.user1).AddAmount(40m).Build());
            }
            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            await unitOfWork.CommitAsync();
            return (project.Id, category.Id, expense.Id, expense.Items.Select(i => i.Id).ToArray());
        }
    }
}
