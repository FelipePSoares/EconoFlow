using System;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Application.Features.ProjectService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    /// <summary>
    /// Every earned-income read path is paid-only. An unpaid invoice carries Date =
    /// default(DateOnly), so a date filter is not enough to keep it out of a list, a year
    /// summary or a project total.
    /// </summary>
    [Collection("Sequential")]
    public class PaidIncomeAccountingTests : CompanyTestBase
    {
        public PaidIncomeAccountingTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task GetAll_ShouldReturnPaidIncomesOnly()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var today = SystemClock.TodayDate;

            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 120m, today.AddDays(-5),
                isPaid: true, receivedDate: today);
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m, today.AddDays(-2));

            var result = incomeService.GetAll(this.project1.Id);

            result.Succeeded.Should().BeTrue();
            result.Data.Should().Contain(income => income.Id == paidInvoice.Id);
            result.Data.Should().NotContain(income => income.Id == unpaidInvoice.Id);
        }

        [Fact]
        public async Task Get_WithARangeThatIncludesTheUnpaidSentinel_ShouldReturnPaidIncomesOnly()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var today = SystemClock.TodayDate;
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m, today.AddDays(-2));

            // DateOnly.MinValue includes the year-1 sentinel of the unpaid invoice: the filter
            // must be IsPaid, never the received-date range.
            var result = incomeService.Get(this.project1.Id, DateOnly.MinValue, today.AddDays(2));

            result.Succeeded.Should().BeTrue();
            result.Data.Should().NotContain(income => income.Id == unpaidInvoice.Id);
        }

        [Fact]
        public async Task GetAsync_ForYearOne_ShouldNotLeakTheUnpaidSentinel()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var today = SystemClock.TodayDate;
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m, today.AddDays(-2));
            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 140m, today.AddDays(-4),
                isPaid: true, receivedDate: today);

            var sentinelYear = await incomeService.GetAsync(this.project1.Id, 1);
            sentinelYear.Succeeded.Should().BeTrue();
            sentinelYear.Data.Should().NotContain(income => income.Id == unpaidInvoice.Id);

            var currentYear = await incomeService.GetAsync(this.project1.Id, today.Year);
            currentYear.Succeeded.Should().BeTrue();
            currentYear.Data.Should().Contain(income => income.Id == paidInvoice.Id);
            currentYear.Data.Should().NotContain(income => income.Id == unpaidInvoice.Id);
        }

        [Fact]
        public async Task GetById_UnpaidInvoice_ShouldReturnABusinessErrorInsteadOfThrowing()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m,
                SystemClock.TodayDate.AddDays(-2));

            var result = incomeService.GetById(this.project1.Id, unpaidInvoice.Id);

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Income.IsPaid));
        }

        [Fact]
        public async Task GetById_PaidInvoice_ShouldBeVisibleWithItsInvoiceMetadata()
        {
            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-6);
            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 130m, invoiceDate,
                dueDate: today, clientName: "ACME", isPaid: true, receivedDate: today);

            var result = incomeService.GetById(this.project1.Id, paidInvoice.Id);

            result.Succeeded.Should().BeTrue();
            result.Data.Id.Should().Be(paidInvoice.Id);
            result.Data.IsPaid.Should().BeTrue();
            result.Data.Date.Should().Be(today);
            result.Data.ClientName.Should().Be("ACME");
            result.Data.InvoiceDate.Should().Be(invoiceDate);
        }

        [Fact]
        public async Task OverviewSummary_ShouldExcludeUnpaidInvoicesFromTotalIncomeAndLatestTransactions()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var today = SystemClock.TodayDate;
            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 1000m, today.AddDays(-4),
                isPaid: true, receivedDate: today.AddDays(-1));
            var from = DateOnly.MinValue;
            var to = today.AddDays(1);

            var before = await projectService.GetOverviewSummaryAsync(this.project1.Id, from, to, 50);
            before.Succeeded.Should().BeTrue();

            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 500m, today.AddDays(-2));

            var after = await projectService.GetOverviewSummaryAsync(this.project1.Id, from, to, 50);

            after.Succeeded.Should().BeTrue();
            after.Data.TotalIncome.Should().Be(before.Data.TotalIncome,
                "an unpaid invoice never counts as earned income until it is paid");
            after.Data.LatestTransactions.Should().Contain(transaction => transaction.Id == paidInvoice.Id);
            after.Data.LatestTransactions.Should().NotContain(transaction => transaction.Id == unpaidInvoice.Id);
        }

        [Fact]
        public async Task GetLatestAsync_ShouldExcludeUnpaidInvoices()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var today = SystemClock.TodayDate;
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 500m, today.AddDays(-2));

            var result = await projectService.GetLatestAsync(this.project1.Id, 50);

            result.Succeeded.Should().BeTrue();
            result.Data.Should().NotContain(transaction => transaction.Id == unpaidInvoice.Id);
        }
    }
}
