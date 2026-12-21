using System;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.ExpenseItemService;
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
    public class ItemRefundServiceTests : BaseTests
    {
        public ItemRefundServiceTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task CreateAsync_ItemRefund_ShouldBelongToTheItemAndReduceBothTotalsOnce()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 30m, 70m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var response = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO
                {
                    Name = "Returned item",
                    Date = SystemClock.TodayDate,
                    Amount = 20m,
                    ExpenseItemId = seeded.ItemIds[0]
                });

            response.Succeeded.Should().BeTrue();
            response.Data.ExpenseItemId.Should().Be(seeded.ItemIds[0]);

            var expense = await unitOfWork.ExpenseRepository.NoTrackable()
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.Amount.Should().Be(100m);
            expense.RefundedAmount.Should().Be(20m);
            expense.NetAmount.Should().Be(80m);
            expense.Items.Single(i => i.Id == seeded.ItemIds[0]).RefundedAmount.Should().Be(20m);
            expense.Items.Single(i => i.Id == seeded.ItemIds[1]).RefundedAmount.Should().Be(0m);
        }

        [Fact]
        public async Task CreateAsync_DirectRefundOnItemisedExpense_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 30m, 70m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var response = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "Direct", Date = SystemClock.TodayDate, Amount = 10m });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundRequiresExpenseItem);
        }

        [Fact]
        public async Task CreateAsync_ItemRefundAboveThatItemsAmount_ShouldFailEvenWhenTheExpenseHasCapacity()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 30m, 70m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var response = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO
                {
                    Name = "Too much for this item",
                    Date = SystemClock.TodayDate,
                    Amount = 31m,
                    ExpenseItemId = seeded.ItemIds[0]
                });

            response.Failed.Should().BeTrue();
            response.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundExceedsExpenseItemAmount);
        }

        [Fact]
        public async Task CreateAsync_ItemRefundMayPrecedeANewerItemButNotTheExpense()
        {
            var seeded = await SeedExpenseAsync(
                100m,
                items: new[] { 30m, 70m },
                expenseDate: SystemClock.TodayDate.AddDays(-5),
                itemDates: new[] { SystemClock.TodayDate.AddDays(-2), SystemClock.TodayDate.AddDays(-2) });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();

            var beforeItem = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO
                {
                    Name = "Before the newer item",
                    Date = SystemClock.TodayDate.AddDays(-3),
                    Amount = 10m,
                    ExpenseItemId = seeded.ItemIds[0]
                });

            beforeItem.Succeeded.Should().BeTrue();

            var beforeExpense = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO
                {
                    Name = "Before the purchase",
                    Date = SystemClock.TodayDate.AddDays(-6),
                    Amount = 10m,
                    ExpenseItemId = seeded.ItemIds[1]
                });

            beforeExpense.Failed.Should().BeTrue();
            beforeExpense.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateBeforeExpenseDate);
        }

        [Fact]
        public async Task UpdateAsync_AddingTheFirstItem_ShouldReattachExistingDirectRefundsToTheGeneratedItem()
        {
            var seeded = await SeedExpenseAsync(100m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseService = scope.ServiceProvider.GetRequiredService<IExpenseService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var refund = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "Existing refund", Date = SystemClock.TodayDate, Amount = 30m });
            refund.Succeeded.Should().BeTrue();

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Operations.Add(new Microsoft.AspNetCore.JsonPatch.Operations.Operation<ExpenseRequestDTO>(
                "add",
                "/items/-",
                null,
                new ExpenseItemRequestDTO { Name = "New item", Amount = 20m, Date = SystemClock.TodayDate }));

            var response = await expenseService.UpdateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                patch);

            response.Succeeded.Should().BeTrue();
            var generatedItem = response.Data.Items.Single(i => i.Amount == 100m);
            generatedItem.Name.Should().Be("Itemised expense");
            generatedItem.RefundedAmount.Should().Be(30m);
            generatedItem.Refunds.Should().ContainSingle(r => r.Id == refund.Data.Id);
            response.Data.Items.Single(i => i.Amount == 20m).RefundedAmount.Should().Be(0m);
            response.Data.Amount.Should().Be(120m);
            response.Data.RefundedAmount.Should().Be(30m);
            response.Data.NetAmount.Should().Be(90m);

            var storedRefund = await unitOfWork.RefundRepository.NoTrackable()
                .SingleAsync(r => r.Id == refund.Data.Id);
            storedRefund.ExpenseItemId.Should().Be(generatedItem.Id);
        }

        [Fact]
        public async Task UpdateAsync_AddingTheFirstItem_ShouldAlsoReattachAlreadyDeletedDirectRefunds()
        {
            var seeded = await SeedExpenseAsync(100m);
            Guid refundId;
            using (var refundScope = this.serviceProvider.CreateScope())
            {
                var refundService = refundScope.ServiceProvider.GetRequiredService<IRefundService>();
                var refund = await refundService.CreateAsync(
                    this.user1,
                    seeded.ProjectId,
                    seeded.CategoryId,
                    seeded.ExpenseId,
                    new RefundRequestDTO { Name = "Deleted refund", Date = SystemClock.TodayDate, Amount = 30m });
                refundId = refund.Data.Id;
                (await refundService.DeleteAsync(
                    seeded.ProjectId,
                    seeded.CategoryId,
                    seeded.ExpenseId,
                    refundId)).Succeeded.Should().BeTrue();
            }

            var patch = new JsonPatchDocument<ExpenseRequestDTO>();
            patch.Operations.Add(new Microsoft.AspNetCore.JsonPatch.Operations.Operation<ExpenseRequestDTO>(
                "add",
                "/items/-",
                null,
                new ExpenseItemRequestDTO { Name = "New item", Amount = 20m, Date = SystemClock.TodayDate }));

            Guid generatedItemId;
            using (var updateScope = this.serviceProvider.CreateScope())
            {
                var expenseService = updateScope.ServiceProvider.GetRequiredService<IExpenseService>();
                var response = await expenseService.UpdateAsync(
                    this.user1,
                    seeded.ProjectId,
                    seeded.CategoryId,
                    seeded.ExpenseId,
                    patch);

                response.Succeeded.Should().BeTrue();
                generatedItemId = response.Data.Items.Single(i => i.Amount == 100m).Id;
            }

            using (var verifyScope = this.serviceProvider.CreateScope())
            {
                var unitOfWork = verifyScope.ServiceProvider.GetRequiredService<IUnitOfWork>();
                var storedRefund = await unitOfWork.RefundRepository.NoTrackable()
                    .IgnoreQueryFilters()
                    .SingleAsync(r => r.Id == refundId);
                storedRefund.ExpenseItemId.Should().Be(generatedItemId);
                storedRefund.IsDeleted.Should().BeTrue();
                storedRefund.WasDeletedWithItem.Should().BeFalse();
            }
        }

        [Fact]
        public async Task UpdateAndRestoreItemRefund_ShouldUseTheItemsRemainingCapacity()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 30m, 70m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var created = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "Item refund", Date = SystemClock.TodayDate, Amount = 20m, ExpenseItemId = seeded.ItemIds[0] });
            created.Succeeded.Should().BeTrue();

            var validPatch = new JsonPatchDocument<RefundRequestDTO>();
            validPatch.Replace(r => r.Amount, 25m);
            var updated = await refundService.UpdateAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                created.Data.Id,
                validPatch);
            updated.Succeeded.Should().BeTrue();
            updated.Data.Amount.Should().Be(25m);

            var invalidPatch = new JsonPatchDocument<RefundRequestDTO>();
            invalidPatch.Replace(r => r.Amount, 31m);
            var rejected = await refundService.UpdateAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                created.Data.Id,
                invalidPatch);
            rejected.Failed.Should().BeTrue();
            rejected.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundExceedsExpenseItemAmount);

            (await refundService.DeleteAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                created.Data.Id)).Succeeded.Should().BeTrue();
            var restored = await refundService.RestoreAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                created.Data.Id);
            restored.Succeeded.Should().BeTrue();

            var expense = await unitOfWork.ExpenseRepository.NoTrackable().SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.RefundedAmount.Should().Be(25m);
            expense.NetAmount.Should().Be(75m);
        }

        [Fact]
        public async Task DeleteAndRestoreItem_ShouldOnlyToggleRefundsThatWereActiveWhenTheItemWasDeleted()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 60m, 40m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseItemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var activeRefund = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "Active", Date = SystemClock.TodayDate, Amount = 20m, ExpenseItemId = seeded.ItemIds[0] });
            var userDeletedRefund = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "Already deleted", Date = SystemClock.TodayDate, Amount = 10m, ExpenseItemId = seeded.ItemIds[0] });
            (await refundService.DeleteAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                userDeletedRefund.Data.Id)).Succeeded.Should().BeTrue();

            (await expenseItemService.DeleteAsync(seeded.ItemIds[0])).Succeeded.Should().BeTrue();

            var deletedItemRefunds = await unitOfWork.RefundRepository.NoTrackable()
                .IgnoreQueryFilters()
                .Where(r => r.ExpenseId == seeded.ExpenseId)
                .ToListAsync();
            deletedItemRefunds.Single(r => r.Id == activeRefund.Data.Id).IsDeleted.Should().BeTrue();
            deletedItemRefunds.Single(r => r.Id == activeRefund.Data.Id).WasDeletedWithItem.Should().BeTrue();
            var alreadyDeleted = deletedItemRefunds.Single(r => r.Id == userDeletedRefund.Data.Id);
            alreadyDeleted.IsDeleted.Should().BeTrue();
            alreadyDeleted.WasDeletedWithItem.Should().BeFalse();
            var expenseAfterDelete = await unitOfWork.ExpenseRepository.NoTrackable()
                .IgnoreQueryFilters()
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            expenseAfterDelete.RefundedAmount.Should().Be(0m);
            expenseAfterDelete.NetAmount.Should().Be(40m);

            (await expenseItemService.RestoreAsync(seeded.ItemIds[0])).Succeeded.Should().BeTrue();

            var restoredRefunds = await unitOfWork.RefundRepository.NoTrackable()
                .IgnoreQueryFilters()
                .Where(r => r.ExpenseId == seeded.ExpenseId)
                .ToListAsync();
            restoredRefunds.Single(r => r.Id == activeRefund.Data.Id).IsDeleted.Should().BeFalse();
            restoredRefunds.Single(r => r.Id == activeRefund.Data.Id).WasDeletedWithItem.Should().BeFalse();
            restoredRefunds.Single(r => r.Id == userDeletedRefund.Data.Id).IsDeleted.Should().BeTrue();
            var expenseAfterRestore = await unitOfWork.ExpenseRepository.NoTrackable()
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            expenseAfterRestore.RefundedAmount.Should().Be(20m);
            expenseAfterRestore.NetAmount.Should().Be(80m);
        }

        [Fact]
        public async Task MoveItem_ShouldCarryItsRefundsToTheTargetExpense()
        {
            var source = await SeedExpenseAsync(100m, items: new[] { 60m, 40m });
            var target = await SeedExpenseAsync(50m, items: new[] { 50m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseItemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var refund = await refundService.CreateAsync(
                this.user1,
                source.ProjectId,
                source.CategoryId,
                source.ExpenseId,
                new RefundRequestDTO { Name = "Moves with item", Date = SystemClock.TodayDate, Amount = 20m, ExpenseItemId = source.ItemIds[0] });
            refund.Succeeded.Should().BeTrue();

            var moved = await expenseItemService.MoveAsync(
                source.ProjectId,
                source.CategoryId,
                source.ExpenseId,
                source.ItemIds[0],
                target.CategoryId,
                target.ExpenseId);

            moved.Succeeded.Should().BeTrue();
            var storedRefund = await unitOfWork.RefundRepository.NoTrackable()
                .SingleAsync(r => r.Id == refund.Data.Id);
            storedRefund.ExpenseId.Should().Be(target.ExpenseId);
            storedRefund.ExpenseItemId.Should().Be(source.ItemIds[0]);
            var oldExpense = await unitOfWork.ExpenseRepository.NoTrackable().SingleAsync(e => e.Id == source.ExpenseId);
            oldExpense.RefundedAmount.Should().Be(0m);
            var newExpense = await unitOfWork.ExpenseRepository.NoTrackable().SingleAsync(e => e.Id == target.ExpenseId);
            newExpense.RefundedAmount.Should().Be(20m);
            newExpense.NetAmount.Should().Be(90m);
        }

        [Fact]
        public async Task CreateAsync_UnknownOrContainerItem_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 30m, 70m });
            using (var unknownScope = this.serviceProvider.CreateScope())
            {
                var refundService = unknownScope.ServiceProvider.GetRequiredService<IRefundService>();
                var unknown = await refundService.CreateAsync(
                    this.user1,
                    seeded.ProjectId,
                    seeded.CategoryId,
                    seeded.ExpenseId,
                    new RefundRequestDTO { Name = "Unknown target", Date = SystemClock.TodayDate, Amount = 5m, ExpenseItemId = Guid.NewGuid() });
                unknown.Failed.Should().BeTrue();
                unknown.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundTargetItemNotFound);
            }

            using (var setupScope = this.serviceProvider.CreateScope())
            {
                var unitOfWork = setupScope.ServiceProvider.GetRequiredService<IUnitOfWork>();
                var expense = await unitOfWork.ExpenseRepository.Trackable()
                    .Include(e => e.Items)
                    .SingleAsync(e => e.Id == seeded.ExpenseId);
                var parent = expense.Items.Single(i => i.Id == seeded.ItemIds[0]);
                parent.AddItem(new ExpenseItemBuilder()
                    .AddName("Child")
                    .AddDate(parent.Date)
                    .AddCreatedBy(this.user1)
                    .AddAmount(10m)
                    .Build());
                await unitOfWork.CommitAsync();
            }

            using (var containerScope = this.serviceProvider.CreateScope())
            {
                var refundService = containerScope.ServiceProvider.GetRequiredService<IRefundService>();
                var container = await refundService.CreateAsync(
                    this.user1,
                    seeded.ProjectId,
                    seeded.CategoryId,
                    seeded.ExpenseId,
                    new RefundRequestDTO { Name = "Parent target", Date = SystemClock.TodayDate, Amount = 5m, ExpenseItemId = seeded.ItemIds[0] });
                container.Failed.Should().BeTrue();
                container.Messages.Should().Contain(m => m.Description == ValidationMessages.ExpenseItemRefundsRequireLeafItem);
            }
        }

        [Fact]
        public async Task RestoreAsync_ItemRefundAboveTheItemsRemainingCapacity_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 30m, 70m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var first = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "First", Date = SystemClock.TodayDate, Amount = 20m, ExpenseItemId = seeded.ItemIds[0] });
            await refundService.DeleteAsync(seeded.ProjectId, seeded.CategoryId, seeded.ExpenseId, first.Data.Id);
            var second = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO { Name = "Second", Date = SystemClock.TodayDate, Amount = 20m, ExpenseItemId = seeded.ItemIds[0] });
            second.Succeeded.Should().BeTrue();

            var restored = await refundService.RestoreAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                first.Data.Id);

            restored.Failed.Should().BeTrue();
            restored.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundExceedsExpenseItemAmount);
        }

        [Fact]
        public async Task RestoreAsync_LegacyDirectRefundOnAnItemisedExpense_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(100m, items: new[] { 30m, 70m });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var expense = await unitOfWork.ExpenseRepository.Trackable()
                .Include(e => e.Refunds)
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            var direct = new RefundBuilder()
                .AddName("Legacy direct")
                .AddDate(SystemClock.TodayDate)
                .AddAmount(10m)
                .AddExpenseId(seeded.ExpenseId)
                .SetDeleted()
                .Build();
            expense.AddRefund(direct);
            unitOfWork.RefundRepository.Insert(direct);
            await unitOfWork.CommitAsync();

            var restored = await refundService.RestoreAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                direct.Id);

            restored.Failed.Should().BeTrue();
            restored.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundRequiresExpenseItem);
        }

        [Fact]
        public async Task MoveItem_ToAnExpenseDatedAfterItsRefund_ShouldFail()
        {
            var source = await SeedExpenseAsync(
                100m,
                items: new[] { 60m, 40m },
                expenseDate: SystemClock.TodayDate.AddDays(-5),
                itemDates: new[] { SystemClock.TodayDate.AddDays(-4), SystemClock.TodayDate.AddDays(-4) });
            var target = await SeedExpenseAsync(50m);
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseItemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var refund = await refundService.CreateAsync(
                this.user1,
                source.ProjectId,
                source.CategoryId,
                source.ExpenseId,
                new RefundRequestDTO
                {
                    Name = "Before target date",
                    Date = SystemClock.TodayDate.AddDays(-3),
                    Amount = 10m,
                    ExpenseItemId = source.ItemIds[0]
                });
            refund.Succeeded.Should().BeTrue();

            var moved = await expenseItemService.MoveAsync(
                source.ProjectId,
                source.CategoryId,
                source.ExpenseId,
                source.ItemIds[0],
                target.CategoryId,
                target.ExpenseId);

            moved.Failed.Should().BeTrue();
            moved.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateBeforeExpenseDate);
        }

        [Fact]
        public async Task RestoreItem_WhoseCascadedRefundsPredateTheExpense_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(
                100m,
                items: new[] { 30m, 70m },
                expenseDate: SystemClock.TodayDate.AddDays(-5),
                itemDates: new[] { SystemClock.TodayDate.AddDays(-5), SystemClock.TodayDate.AddDays(-5) });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var expenseItemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var refund = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO
                {
                    Name = "Before moved expense date",
                    Date = SystemClock.TodayDate.AddDays(-4),
                    Amount = 10m,
                    ExpenseItemId = seeded.ItemIds[0]
                });
            refund.Succeeded.Should().BeTrue();
            (await expenseItemService.DeleteAsync(seeded.ItemIds[0])).Succeeded.Should().BeTrue();
            var expense = await unitOfWork.ExpenseRepository.Trackable().SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.SetDate(SystemClock.TodayDate);
            await unitOfWork.CommitAsync();

            var restored = await expenseItemService.RestoreAsync(seeded.ItemIds[0]);

            restored.Failed.Should().BeTrue();
            restored.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateBeforeExpenseDate);
        }

        [Fact]
        public async Task RestoreItemRefund_BeforeTheCurrentExpenseDate_ShouldFail()
        {
            var seeded = await SeedExpenseAsync(
                100m,
                items: new[] { 30m, 70m },
                expenseDate: SystemClock.TodayDate.AddDays(-5),
                itemDates: new[] { SystemClock.TodayDate.AddDays(-5), SystemClock.TodayDate.AddDays(-5) });
            using var scope = this.serviceProvider.CreateScope();
            var refundService = scope.ServiceProvider.GetRequiredService<IRefundService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var refund = await refundService.CreateAsync(
                this.user1,
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                new RefundRequestDTO
                {
                    Name = "Before moved expense date",
                    Date = SystemClock.TodayDate.AddDays(-4),
                    Amount = 10m,
                    ExpenseItemId = seeded.ItemIds[0]
                });
            refund.Succeeded.Should().BeTrue();
            (await refundService.DeleteAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                refund.Data.Id)).Succeeded.Should().BeTrue();
            var expense = await unitOfWork.ExpenseRepository.Trackable().SingleAsync(e => e.Id == seeded.ExpenseId);
            expense.SetDate(SystemClock.TodayDate);
            await unitOfWork.CommitAsync();

            var restored = await refundService.RestoreAsync(
                seeded.ProjectId,
                seeded.CategoryId,
                seeded.ExpenseId,
                refund.Data.Id);

            restored.Failed.Should().BeTrue();
            restored.Messages.Should().Contain(m => m.Description == ValidationMessages.RefundDateBeforeExpenseDate);
        }

        [Fact]
        public async Task MoveItem_WhenAttachedLegacyRefundsExceedTheGeneratedItem_ShouldNotMoveAnything()
        {
            var source = await SeedExpenseAsync(30m, items: new[] { 30m });
            var target = await SeedExpenseAsync(50m);
            using (var corruptScope = this.serviceProvider.CreateScope())
            {
                var unitOfWork = corruptScope.ServiceProvider.GetRequiredService<IUnitOfWork>();
                var targetExpense = await unitOfWork.ExpenseRepository.Trackable()
                    .Include(e => e.Refunds)
                    .SingleAsync(e => e.Id == target.ExpenseId);
                var invalidDirect = new RefundBuilder()
                    .AddName("Corrupt legacy direct refund")
                    .AddDate(SystemClock.TodayDate)
                    .AddAmount(60m)
                    .AddExpenseId(target.ExpenseId)
                    .Build();
                targetExpense.AddRefund(invalidDirect);
                unitOfWork.RefundRepository.Insert(invalidDirect);
                await unitOfWork.CommitAsync();
            }

            using var scope = this.serviceProvider.CreateScope();
            var expenseItemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var moved = await expenseItemService.MoveAsync(
                source.ProjectId,
                source.CategoryId,
                source.ExpenseId,
                source.ItemIds[0],
                target.CategoryId,
                target.ExpenseId);

            moved.Failed.Should().BeTrue();
            using var verifyScope = this.serviceProvider.CreateScope();
            var verifyUnitOfWork = verifyScope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var persistedSource = await verifyUnitOfWork.ExpenseRepository.NoTrackable()
                .SingleAsync(e => e.Id == source.ExpenseId);
            persistedSource.Items.Should().ContainSingle(i => i.Id == source.ItemIds[0]);
            var persistedTarget = await verifyUnitOfWork.ExpenseRepository.NoTrackable()
                .SingleAsync(e => e.Id == target.ExpenseId);
            persistedTarget.Items.Should().BeEmpty();
        }

        [Fact]
        public async Task RestoreItem_WhenAttachedLegacyRefundsExceedTheRestoredExpense_ShouldNotRestoreAnything()
        {
            var seeded = await SeedExpenseAsync(50m, items: new[] { 30m });
            using var scope = this.serviceProvider.CreateScope();
            var expenseItemService = scope.ServiceProvider.GetRequiredService<IExpenseItemService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            (await expenseItemService.DeleteAsync(seeded.ItemIds[0])).Succeeded.Should().BeTrue();
            var expense = await unitOfWork.ExpenseRepository.Trackable()
                .Include(e => e.Refunds)
                .SingleAsync(e => e.Id == seeded.ExpenseId);
            var invalidDirect = new RefundBuilder()
                .AddName("Corrupt legacy direct refund")
                .AddDate(SystemClock.TodayDate)
                .AddAmount(90m)
                .AddExpenseId(seeded.ExpenseId)
                .Build();
            expense.AddRefund(invalidDirect);
            unitOfWork.RefundRepository.Insert(invalidDirect);
            await unitOfWork.CommitAsync();

            var restored = await expenseItemService.RestoreAsync(seeded.ItemIds[0]);

            restored.Failed.Should().BeTrue();
            using var verifyScope = this.serviceProvider.CreateScope();
            var verifyUnitOfWork = verifyScope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var persistedItem = await verifyUnitOfWork.ExpenseItemRepository.NoTrackable()
                .IgnoreQueryFilters()
                .SingleAsync(i => i.Id == seeded.ItemIds[0]);
            persistedItem.IsDeleted.Should().BeTrue();
        }

        private async Task<SeededExpense> SeedExpenseAsync(
            decimal amount,
            decimal[]? items = null,
            DateOnly? expenseDate = null,
            DateOnly[]? itemDates = null)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var project = await unitOfWork.ProjectRepository.Trackable()
                .Include(p => p.Categories)
                .FirstAsync(p => p.Id == this.project1.Id);
            var category = new CategoryBuilder().AddName($"Item Refund Category {Guid.NewGuid():N}").Build();
            project.AddCategory(category);
            unitOfWork.CategoryRepository.InsertOrUpdate(category);

            var date = expenseDate ?? SystemClock.TodayDate;
            var expense = new ExpenseBuilder()
                .AddName("Itemised expense")
                .AddDate(date)
                .AddCreatedBy(this.user1)
                .AddAmount(amount)
                .Build();

            for (var index = 0; items != null && index < items.Length; index++)
            {
                var itemDate = itemDates != null && index < itemDates.Length ? itemDates[index] : date;
                expense.AddItem(new ExpenseItemBuilder()
                    .AddName($"Item {index + 1}")
                    .AddDate(itemDate)
                    .AddAmount(items[index])
                    .AddCreatedBy(this.user1)
                    .Build());
            }

            category.AddExpense(expense);
            unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
            await unitOfWork.CommitAsync();

            return new SeededExpense(
                project.Id,
                category.Id,
                expense.Id,
                expense.Items.Select(i => i.Id).ToArray());
        }

        private sealed record SeededExpense(Guid ProjectId, Guid CategoryId, Guid ExpenseId, Guid[] ItemIds);
    }
}
