using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.CompanyInvoiceService;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    [Collection("Sequential")]
    public class CompanyInvoiceServiceTests : CompanyTestBase
    {
        public CompanyInvoiceServiceTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task CreateAsync_ShouldAlwaysCreateAnUnpaidInvoiceWithoutAReceivedDate()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-2);
            var dueDate = today.AddDays(5);

            var result = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Website redesign", 1200m, invoiceDate, dueDate, "ACME"));

            result.Succeeded.Should().BeTrue();
            result.Data.Id.Should().NotBeEmpty();
            result.Data.Name.Should().Be("Website redesign");
            result.Data.Amount.Should().Be(1200m);
            result.Data.ClientName.Should().Be("ACME");
            result.Data.InvoiceDate.Should().Be(invoiceDate);
            result.Data.DueDate.Should().Be(dueDate);
            result.Data.IsPaid.Should().BeFalse();
            result.Data.ReceivedDate.Should().BeNull();
            result.Data.Status.Should().Be(CompanyInvoiceStatus.Unpaid);

            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == result.Data.Id);
            persisted.Name.Should().Be("Website redesign");
            persisted.IsPaid.Should().BeFalse();
            persisted.Date.Should().Be(default(DateOnly), "an unpaid invoice carries no received date");
            persisted.InvoiceDate.Should().Be(invoiceDate);
            persisted.DueDate.Should().Be(dueDate);
            persisted.ClientName.Should().Be("ACME");
        }

        [Fact]
        public async Task CreateAsync_WithInvalidInvoiceDate_ShouldReturnAValidationErrorAndNotPersist()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            await MarkProjectAsCompanyAsync(this.project1.Id);

            var result = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Invalid invoice", 100m, SystemClock.TodayDate.AddDays(1)));

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Income.InvoiceDate));
            unitOfWork.IncomeRepository.NoTrackable()
                .Any(income => income.Name == "Invalid invoice")
                .Should().BeFalse();
        }

        [Fact]
        public async Task CreateAsync_OnAPersonalProject_ShouldReturnABusinessErrorAndNotPersist()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var result = await service.CreateAsync(this.user1, this.project1.Id, Request("Not allowed"));

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Domain.FinancialProject.Project.IsCompany));
            unitOfWork.IncomeRepository.NoTrackable()
                .Any(income => income.Name == "Not allowed")
                .Should().BeFalse();
        }

        [Fact]
        public async Task AllInvoiceRoutes_OnAPersonalProject_ShouldReturnABusinessError()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 100m, today.AddDays(-3),
                isPaid: true, receivedDate: today, makeCompany: false);

            var responses = new List<FpsSoftware.Chassis.AppResponse>
            {
                await service.GetAllAsync(this.project1.Id),
                await service.GetByIdAsync(this.project1.Id, paidInvoice.Id),
                await service.UpdateAsync(this.project1.Id, paidInvoice.Id, Request("Changed")),
                await service.DeleteAsync(this.project1.Id, paidInvoice.Id),
                await service.PayAsync(this.project1.Id, paidInvoice.Id),
                await service.ReverseAsync(this.project1.Id, paidInvoice.Id),
                await service.GetSummaryAsync(this.project1.Id)
            };

            responses.Should().OnlyContain(response => !response.Succeeded);
            responses.Should().OnlyContain(response =>
                response.Messages.Any(message => message.Code == nameof(Domain.FinancialProject.Project.IsCompany)));

            var persisted = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == paidInvoice.Id);
            persisted.IsPaid.Should().BeTrue();
            persisted.IsDeleted.Should().BeFalse();
            persisted.Name.Should().Be("Paid invoice");
        }

        [Fact]
        public async Task GetAllAsync_ShouldReturnPaidAndUnpaidInvoicesOrderedByInvoiceDateThenId()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var today = SystemClock.TodayDate;

            var olderPaid = await SeedInvoiceAsync(this.project1.Id, "Older paid", 100m, today.AddDays(-10),
                dueDate: today.AddDays(-5), isPaid: true, receivedDate: today);
            var sameDateFirst = await SeedInvoiceAsync(this.project1.Id, "Same date first", 110m, today.AddDays(-2),
                clientName: "First");
            var sameDateSecond = await SeedInvoiceAsync(this.project1.Id, "Same date second", 120m, today.AddDays(-2),
                dueDate: today.AddDays(-1), clientName: "Second");
            var softDeleted = await SeedInvoiceAsync(this.project1.Id, "Deleted", 130m, today.AddDays(-3));
            await SoftDeleteInvoiceAsync(softDeleted.Id);

            var result = await service.GetAllAsync(this.project1.Id);

            result.Succeeded.Should().BeTrue();
            var expectedOrder = new[] { sameDateFirst.Id, sameDateSecond.Id }
                .OrderBy(id => id)
                .Concat([olderPaid.Id]);
            result.Data.Select(invoice => invoice.Id).Should().Equal(expectedOrder);
            result.Data.Single(invoice => invoice.Id == olderPaid.Id).Status.Should().Be(CompanyInvoiceStatus.Paid);
            result.Data.Single(invoice => invoice.Id == olderPaid.Id).ReceivedDate.Should().Be(today);
            result.Data.Single(invoice => invoice.Id == sameDateSecond.Id).Status.Should().Be(CompanyInvoiceStatus.Overdue);
            result.Data.Single(invoice => invoice.Id == sameDateSecond.Id).ReceivedDate.Should().BeNull();
            result.Data.Single(invoice => invoice.Id == sameDateFirst.Id).Status.Should().Be(CompanyInvoiceStatus.Unpaid);
        }

        [Fact]
        public async Task GetByIdAsync_ForeignNonInvoiceAndMissingRecords_ShouldBeNotFound()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            await MarkProjectAsCompanyAsync(this.project2.Id);
            var today = SystemClock.TodayDate;
            var foreignInvoice = await SeedInvoiceAsync(this.project2.Id, "Foreign invoice", 100m, today.AddDays(-1));
            var nonInvoice = this.project1.Incomes.First().Id;

            await AssertNotFound(() => service.GetByIdAsync(this.project1.Id, foreignInvoice.Id));
            await AssertNotFound(() => service.GetByIdAsync(this.project1.Id, nonInvoice));
            await AssertNotFound(() => service.GetByIdAsync(this.project1.Id, Guid.NewGuid()));
        }

        [Fact]
        public async Task GetByIdAsync_ShouldReturnTheInvoiceIncludingItsDerivedStatus()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-4);
            var invoice = await SeedInvoiceAsync(this.project1.Id, "Invoice", 100m, invoiceDate,
                dueDate: today.AddDays(-1), clientName: "ACME");

            var result = await service.GetByIdAsync(this.project1.Id, invoice.Id);

            result.Succeeded.Should().BeTrue();
            result.Data.Id.Should().Be(invoice.Id);
            result.Data.Name.Should().Be("Invoice");
            result.Data.Status.Should().Be(CompanyInvoiceStatus.Overdue);
            result.Data.ClientName.Should().Be("ACME");
            result.Data.InvoiceDate.Should().Be(invoiceDate);
            result.Data.IsPaid.Should().BeFalse();
            result.Data.ReceivedDate.Should().BeNull();
        }

        [Fact]
        public async Task GetAsync_MissingProject_ShouldThrowProjectNotFound()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();

            await AssertNotFound(() => service.GetAllAsync(Guid.NewGuid()));
            await AssertNotFound(() => service.GetSummaryAsync(Guid.NewGuid()));
        }

        [Fact]
        public async Task UpdateAsync_ShouldReplaceEditableFieldsOfAnUnpaidInvoice()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var created = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Original", 100m, today.AddDays(-3), today.AddDays(-1), "Old client"));
            var newInvoiceDate = today.AddDays(-5);
            var newDueDate = today.AddDays(10);

            var result = await service.UpdateAsync(this.project1.Id, created.Data.Id,
                Request("Updated", 250m, newInvoiceDate, newDueDate, "New client"));

            result.Succeeded.Should().BeTrue();
            result.Data.Name.Should().Be("Updated");
            result.Data.Amount.Should().Be(250m);
            result.Data.ClientName.Should().Be("New client");
            result.Data.InvoiceDate.Should().Be(newInvoiceDate);
            result.Data.DueDate.Should().Be(newDueDate);
            result.Data.IsPaid.Should().BeFalse();
            result.Data.ReceivedDate.Should().BeNull();

            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == created.Data.Id);
            persisted.Name.Should().Be("Updated");
            persisted.Amount.Should().Be(250m);
            persisted.ClientName.Should().Be("New client");
            persisted.InvoiceDate.Should().Be(newInvoiceDate);
            persisted.DueDate.Should().Be(newDueDate);
            persisted.IsPaid.Should().BeFalse();
            persisted.Date.Should().Be(default(DateOnly));
        }

        [Fact]
        public async Task UpdateAsync_ShouldReturnABusinessErrorForAPaidInvoice()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var created = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Original", 100m, today.AddDays(-3), today.AddDays(-1), "Old client"));
            (await service.PayAsync(this.project1.Id, created.Data.Id)).Succeeded.Should().BeTrue();

            var result = await service.UpdateAsync(this.project1.Id, created.Data.Id,
                Request("Hijacked", 1m, today.AddDays(-4), null, "Other"));

            result.Succeeded.Should().BeFalse();
            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == created.Data.Id);
            persisted.Name.Should().Be("Original");
            persisted.Amount.Should().Be(100m);
            persisted.ClientName.Should().Be("Old client");
            persisted.IsPaid.Should().BeTrue();
        }

        [Fact]
        public async Task UpdateAsync_WithAnInvalidInvoiceDate_ShouldReturnAValidationErrorAndNotPersist()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var created = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Original", 100m, today.AddDays(-3)));

            var result = await service.UpdateAsync(this.project1.Id, created.Data.Id,
                Request("Invalid", 100m, today.AddDays(1)));

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Income.InvoiceDate));
            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == created.Data.Id);
            persisted.Name.Should().Be("Original");
            persisted.InvoiceDate.Should().Be(today.AddDays(-3));
        }

        [Fact]
        public async Task DeleteAsync_ShouldSoftDeleteAnUnpaidInvoiceOnly()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var created = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Invoice", 100m, today.AddDays(-3)));

            var delete = await service.DeleteAsync(this.project1.Id, created.Data.Id);

            delete.Succeeded.Should().BeTrue();
            var persisted = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == created.Data.Id);
            persisted.IsDeleted.Should().BeTrue();
            (await service.GetAllAsync(this.project1.Id)).Data
                .Should().NotContain(invoice => invoice.Id == created.Data.Id);
        }

        [Fact]
        public async Task DeleteAsync_PaidInvoice_ShouldReturnABusinessError()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var created = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Invoice", 100m, today.AddDays(-3)));
            (await service.PayAsync(this.project1.Id, created.Data.Id)).Succeeded.Should().BeTrue();

            var result = await service.DeleteAsync(this.project1.Id, created.Data.Id);

            result.Succeeded.Should().BeFalse();
            var persisted = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == created.Data.Id);
            persisted.IsDeleted.Should().BeFalse();
            persisted.IsPaid.Should().BeTrue();
        }

        [Fact]
        public async Task WriteRoutes_ForeignNonInvoiceAndMissingRecords_ShouldBeNotFound()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            await MarkProjectAsCompanyAsync(this.project2.Id);
            var today = SystemClock.TodayDate;
            var foreignInvoice = await SeedInvoiceAsync(this.project2.Id, "Foreign invoice", 100m, today.AddDays(-1));
            var nonInvoice = this.project1.Incomes.First().Id;
            Guid[] targets = [foreignInvoice.Id, nonInvoice, Guid.NewGuid()];

            foreach (var target in targets)
            {
                await AssertNotFound(() => service.UpdateAsync(this.project1.Id, target,
                    Request("Changed", 100m, today.AddDays(-2))));
                await AssertNotFound(() => service.DeleteAsync(this.project1.Id, target));
                await AssertNotFound(() => service.PayAsync(this.project1.Id, target));
                await AssertNotFound(() => service.ReverseAsync(this.project1.Id, target));
            }
        }

        [Fact]
        public async Task PayAsync_ShouldRecordBackendToday_AndBeIdempotent()
        {
            var today = SystemClock.TodayDate;
            var clock = new FakeTimeProvider(new DateTimeOffset(today.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero));
            SystemClock.Provider = clock;

            try
            {
                using var scope = this.serviceProvider.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
                var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
                await MarkProjectAsCompanyAsync(this.project1.Id);
                var invoiceDate = today.AddDays(-26);
                var dueDate = today.AddDays(-14);
                var created = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("Invoice", 100m, invoiceDate, dueDate, "ACME"));

                var paid = await service.PayAsync(this.project1.Id, created.Data.Id);

                paid.Succeeded.Should().BeTrue();
                paid.Data.IsPaid.Should().BeTrue();
                paid.Data.ReceivedDate.Should().Be(today,
                    "the received date is the backend's current calendar date (UTC)");
                paid.Data.Status.Should().Be(CompanyInvoiceStatus.Paid);
                paid.Data.InvoiceDate.Should().Be(invoiceDate);
                paid.Data.DueDate.Should().Be(dueDate);
                paid.Data.ClientName.Should().Be("ACME");
                paid.Data.Name.Should().Be("Invoice");
                paid.Data.Amount.Should().Be(100m);

                clock.Advance(TimeSpan.FromDays(3));
                var paidAgain = await service.PayAsync(this.project1.Id, created.Data.Id);
                paidAgain.Succeeded.Should().BeTrue();
                paidAgain.Data.ReceivedDate.Should().Be(today,
                    "a repeated pay must never overwrite the original received date");

                var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == created.Data.Id);
                persisted.IsPaid.Should().BeTrue();
                persisted.Date.Should().Be(today);
                persisted.InvoiceDate.Should().Be(invoiceDate);
            }
            finally
            {
                SystemClock.Reset();
            }
        }

        [Fact]
        public async Task PaidInvoice_ShouldAppearInPaidIncomeViews_UntilItsPaymentIsReversed()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var created = await service.CreateAsync(this.user1, this.project1.Id,
                Request("Invoice", 100m, today.AddDays(-3), today.AddDays(5), "ACME"));
            (await service.PayAsync(this.project1.Id, created.Data.Id)).Succeeded.Should().BeTrue();

            incomeService.GetById(this.project1.Id, created.Data.Id).Data.IsPaid.Should().BeTrue();
            incomeService.GetAll(this.project1.Id).Data.Should().Contain(i => i.Id == created.Data.Id);

            var reversed = await service.ReverseAsync(this.project1.Id, created.Data.Id);

            reversed.Succeeded.Should().BeTrue();
            reversed.Data.IsPaid.Should().BeFalse();
            reversed.Data.ReceivedDate.Should().BeNull();
            reversed.Data.InvoiceDate.Should().Be(today.AddDays(-3));
            reversed.Data.DueDate.Should().Be(today.AddDays(5));
            reversed.Data.ClientName.Should().Be("ACME");
            reversed.Data.Status.Should().Be(CompanyInvoiceStatus.Unpaid);

            var persisted = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == created.Data.Id);
            persisted.Date.Should().Be(default(DateOnly));
            persisted.IsPaid.Should().BeFalse();
            persisted.InvoiceDate.Should().Be(today.AddDays(-3));

            incomeService.GetById(this.project1.Id, created.Data.Id).Succeeded.Should().BeFalse();
            incomeService.GetAll(this.project1.Id).Data.Should().NotContain(i => i.Id == created.Data.Id);

            var reversedAgain = await service.ReverseAsync(this.project1.Id, created.Data.Id);
            reversedAgain.Succeeded.Should().BeTrue();
            reversedAgain.Data.IsPaid.Should().BeFalse();
            reversedAgain.Data.ReceivedDate.Should().BeNull();
        }

        [Fact]
        public async Task Summary_ShouldDeriveCountsAmountsAndAverageFromPersistedInvoiceData()
        {
            var today = SystemClock.TodayDate;
            var clock = new FakeTimeProvider(new DateTimeOffset(today.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero));
            SystemClock.Provider = clock;

            try
            {
                using var scope = this.serviceProvider.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
                await MarkProjectAsCompanyAsync(this.project1.Id);

                var firstPaid = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("Paid 1", 100m, today.AddDays(-40), today.AddDays(-25)));
                (await service.PayAsync(this.project1.Id, firstPaid.Data.Id)).Succeeded.Should().BeTrue();

                clock.Advance(TimeSpan.FromDays(10));
                var secondPaid = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("Paid 2", 200m, today.AddDays(-21), today.AddDays(15)));
                (await service.PayAsync(this.project1.Id, secondPaid.Data.Id)).Succeeded.Should().BeTrue();

                var notOverdue = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("Not overdue", 300m, today.AddDays(-30), today.AddDays(20)));
                var overdue = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("Overdue", 400m, today.AddDays(-35), today.AddDays(9)));
                var dueToday = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("Due today", 500m, today.AddDays(-31), today.AddDays(10)));
                var withoutDueDate = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("No due date", 600m, today.AddDays(-32)));
                var deleted = await service.CreateAsync(this.user1, this.project1.Id,
                    Request("Deleted", 700m, today.AddDays(-33), today.AddDays(11)));
                (await service.DeleteAsync(this.project1.Id, deleted.Data.Id)).Succeeded.Should().BeTrue();
                var deletedPaid = await SeedInvoiceAsync(this.project1.Id, "Deleted paid", 800m,
                    today.AddDays(-50), isPaid: true, receivedDate: today.AddDays(10));
                await SoftDeleteInvoiceAsync(deletedPaid.Id);

                var summary = await service.GetSummaryAsync(this.project1.Id);

                summary.Succeeded.Should().BeTrue();
                summary.Data.UnpaidCount.Should().Be(4);
                summary.Data.UnpaidAmount.Should().Be(1800m);
                summary.Data.OverdueCount.Should().Be(1);
                summary.Data.OverdueAmount.Should().Be(400m);
                summary.Data.PaidCount.Should().Be(2);
                summary.Data.AveragePaymentDays.Should().Be(35.5m,
                    "(40 + 31) / 2; soft-deleted invoices do not count");

                (await service.GetByIdAsync(this.project1.Id, overdue.Data.Id)).Data.Status
                    .Should().Be(CompanyInvoiceStatus.Overdue);
                (await service.GetByIdAsync(this.project1.Id, dueToday.Data.Id)).Data.Status
                    .Should().Be(CompanyInvoiceStatus.Unpaid, "a due date equal to today is not overdue yet");
                (await service.GetByIdAsync(this.project1.Id, notOverdue.Data.Id)).Data.Status
                    .Should().Be(CompanyInvoiceStatus.Unpaid);
                (await service.GetByIdAsync(this.project1.Id, withoutDueDate.Data.Id)).Data.Status
                    .Should().Be(CompanyInvoiceStatus.Unpaid);
            }
            finally
            {
                SystemClock.Reset();
            }
        }

        [Fact]
        public async Task Summary_WithNoPaidInvoices_ShouldReturnANullAverage()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            await service.CreateAsync(this.user1, this.project1.Id,
                Request("Unpaid", 100m, SystemClock.TodayDate.AddDays(-1)));

            var summary = await service.GetSummaryAsync(this.project1.Id);

            summary.Succeeded.Should().BeTrue();
            summary.Data.UnpaidCount.Should().Be(1);
            summary.Data.UnpaidAmount.Should().Be(100m);
            summary.Data.OverdueCount.Should().Be(0);
            summary.Data.OverdueAmount.Should().Be(0m);
            summary.Data.PaidCount.Should().Be(0);
            summary.Data.AveragePaymentDays.Should().BeNull();
        }

        [Fact]
        public async Task Summary_WithNoInvoices_ShouldReturnZerosAndNullAverage()
        {
            using var scope = this.serviceProvider.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
            await MarkProjectAsCompanyAsync(this.project1.Id);

            var summary = await service.GetSummaryAsync(this.project1.Id);

            summary.Succeeded.Should().BeTrue();
            summary.Data.UnpaidCount.Should().Be(0);
            summary.Data.UnpaidAmount.Should().Be(0m);
            summary.Data.OverdueCount.Should().Be(0);
            summary.Data.OverdueAmount.Should().Be(0m);
            summary.Data.PaidCount.Should().Be(0);
            summary.Data.AveragePaymentDays.Should().BeNull();
        }

        private static CompanyInvoiceRequestDTO Request(
            string name,
            decimal amount = 100m,
            DateOnly? invoiceDate = null,
            DateOnly? dueDate = null,
            string? clientName = null)
            => new()
            {
                Name = name,
                Amount = amount,
                InvoiceDate = invoiceDate ?? SystemClock.TodayDate.AddDays(-1),
                DueDate = dueDate,
                ClientName = clientName
            };

        private static async Task AssertNotFound(Func<Task> action)
            => await action.Should().ThrowAsync<KeyNotFoundException>();
    }
}
