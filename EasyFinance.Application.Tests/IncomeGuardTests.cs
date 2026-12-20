using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.AspNetCore.JsonPatch.Operations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    /// <summary>
    /// The generic income endpoints are the paid-income contract. They must never expose,
    /// edit, delete or restore an unpaid company invoice; only the company invoice routes may.
    /// </summary>
    [Collection("Sequential")]
    public class IncomeGuardTests : CompanyTestBase
    {
        public IncomeGuardTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task UpdateAsync_OnUnpaidInvoice_ShouldReturnErrorWithoutMappingOrChangingIt()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-3);
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Invoice", 100m, invoiceDate,
                dueDate: today, clientName: "ACME");

            var patch = new JsonPatchDocument<IncomeRequestDTO>();
            patch.Replace(dto => dto.Name, "Hijacked");
            patch.Replace(dto => dto.Amount, 1m);

            var result = await incomeService.UpdateAsync(this.user1, this.project1.Id, unpaidInvoice.Id, patch);

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Income.IsPaid));

            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == unpaidInvoice.Id);
            persisted.Name.Should().Be("Invoice");
            persisted.Amount.Should().Be(100m);
            persisted.IsPaid.Should().BeFalse();
            persisted.Date.Should().Be(default(DateOnly));
            persisted.InvoiceDate.Should().Be(invoiceDate);
            persisted.ClientName.Should().Be("ACME");
        }

        [Theory]
        [InlineData("/isPaid")]
        [InlineData("/IsPaid")]
        [InlineData("/clientName")]
        [InlineData("/invoiceDate")]
        [InlineData("/dueDate")]
        [InlineData("/receivedDate")]
        public async Task UpdateAsync_WithPaymentOrInvoiceMetadataPath_ShouldReturnErrorBeforeApplyingThePatch(string path)
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var income = this.project1.Incomes.First();
            var originalName = income.Name;
            var patch = new JsonPatchDocument<IncomeRequestDTO>();
            patch.Operations.Add(new Operation<IncomeRequestDTO>("replace", path, null, "tampered"));

            var result = await incomeService.UpdateAsync(this.user1, this.project1.Id, income.Id, patch);

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().NotBeEmpty();

            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == income.Id);
            persisted.Name.Should().Be(originalName);
            persisted.IsPaid.Should().BeTrue();
        }

        [Fact]
        public async Task CreateAsync_FromGenericEndpoint_ShouldAlwaysCreatePaidIncomeWithoutInvoiceMetadata()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var result = await incomeService.CreateAsync(this.user1, this.project1.Id, new IncomeRequestDTO
            {
                Name = "Salary",
                Amount = 100m,
                Date = SystemClock.TodayDate
            });

            result.Succeeded.Should().BeTrue();
            result.Data.IsPaid.Should().BeTrue();
            result.Data.ClientName.Should().BeNull();
            result.Data.InvoiceDate.Should().BeNull();
            result.Data.DueDate.Should().BeNull();

            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == result.Data.Id);
            persisted.IsPaid.Should().BeTrue();
            persisted.InvoiceDate.Should().BeNull();
            persisted.ClientName.Should().BeNull();
            persisted.DueDate.Should().BeNull();
        }

        [Fact]
        public async Task UpdateAsync_PaidInvoice_ShouldStillAllowTheGenericFields()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 100m, today.AddDays(-3),
                clientName: "ACME", isPaid: true, receivedDate: today);

            var patch = new JsonPatchDocument<IncomeRequestDTO>();
            patch.Replace(dto => dto.Name, "Renamed invoice");

            var result = await incomeService.UpdateAsync(this.user1, this.project1.Id, paidInvoice.Id, patch);

            result.Succeeded.Should().BeTrue();
            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == paidInvoice.Id);
            persisted.Name.Should().Be("Renamed invoice");
            persisted.IsPaid.Should().BeTrue();
            persisted.InvoiceDate.Should().Be(today.AddDays(-3));
            persisted.ClientName.Should().Be("ACME");
            persisted.Date.Should().Be(today);
        }

        [Fact]
        public async Task DeleteAsync_UnpaidInvoice_ShouldReturnErrorAndKeepItUndeleted()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m,
                SystemClock.TodayDate.AddDays(-2));

            var result = await incomeService.DeleteAsync(this.project1.Id, unpaidInvoice.Id);

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Income.IsPaid));

            var persisted = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == unpaidInvoice.Id);
            persisted.IsDeleted.Should().BeFalse();
        }

        [Fact]
        public async Task RestoreAsync_UnpaidInvoice_ShouldReturnErrorAndKeepItDeleted()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m,
                SystemClock.TodayDate.AddDays(-2));
            await SoftDeleteInvoiceAsync(unpaidInvoice.Id);

            var result = await incomeService.RestoreAsync(this.project1.Id, unpaidInvoice.Id);

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Income.IsPaid));

            var persisted = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == unpaidInvoice.Id);
            persisted.IsDeleted.Should().BeTrue();
        }

        [Fact]
        public async Task DeleteAsync_PaidInvoice_ShouldKeepTheExistingSoftDeleteBehaviour()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 130m, today.AddDays(-2),
                isPaid: true, receivedDate: today);

            var result = await incomeService.DeleteAsync(this.project1.Id, paidInvoice.Id);

            result.Succeeded.Should().BeTrue();
            var persisted = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == paidInvoice.Id);
            persisted.IsDeleted.Should().BeTrue();
        }
    }
}
