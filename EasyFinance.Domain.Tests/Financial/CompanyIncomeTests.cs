using System;
using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.AccessControl;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;

namespace EasyFinance.Domain.Tests.Financial
{
    /// <summary>
    /// Domain rules for company invoices: an income is paid by default (existing rows and
    /// the existing income flows), an unpaid invoice carries no received date, and marking
    /// it paid records the backend's calendar date while preserving the invoice date.
    /// </summary>
    public class CompanyIncomeTests
    {
        private const string ClientNameTooLongCode = nameof(Domain.Financial.Income.ClientName);

        [Fact]
        public void NewIncome_ShouldBePaid_WithNoInvoiceMetadata()
        {
            var income = new IncomeBuilder().AddAmount(100m).Build();

            income.IsPaid.Should().BeTrue();
            income.InvoiceDate.Should().BeNull();
            income.ClientName.Should().BeNull();
            income.DueDate.Should().BeNull();
            income.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void Constructor_WithIsPaidFalse_ShouldCreateAValidUnpaidInvoice_WithoutReceivedDate()
        {
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-2);
            var dueDate = today.AddDays(2);

            var income = new Income(
                name: "Invoice",
                amount: 120m,
                createdBy: new UserBuilder().Build(),
                isPaid: false,
                clientName: "ACME",
                invoiceDate: invoiceDate,
                dueDate: dueDate);

            income.IsPaid.Should().BeFalse();
            income.Date.Should().Be(default(DateOnly));
            income.ClientName.Should().Be("ACME");
            income.InvoiceDate.Should().Be(invoiceDate);
            income.DueDate.Should().Be(dueDate);
            income.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void UnpaidIncome_ShouldCarryNoReceivedDate_AndKeepItsInvoiceMetadata()
        {
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-10);
            var dueDate = today.AddDays(5);

            var income = new IncomeBuilder()
                .AsUnpaid(invoiceDate)
                .AddClientName("ACME")
                .AddDueDate(dueDate)
                .AddAmount(250m)
                .Build();

            income.IsPaid.Should().BeFalse();
            income.Date.Should().Be(default(DateOnly), "an unpaid invoice has no received date");
            income.InvoiceDate.Should().Be(invoiceDate);
            income.ClientName.Should().Be("ACME");
            income.DueDate.Should().Be(dueDate);
            income.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void UnpaidIncome_WithoutInvoiceDate_ShouldFailValidation()
        {
            var income = new IncomeBuilder().AsUnpaid().AddAmount(100m).Build();

            var result = income.Validate;

            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("InvoiceDate");
            message.Description.Should().Be(ValidationMessages.InvoiceDateRequired);
        }

        [Fact]
        public void UnpaidIncome_WithDefaultInvoiceDate_ShouldFailValidation()
        {
            var income = new IncomeBuilder().AsUnpaid(default(DateOnly)).AddAmount(100m).Build();

            var result = income.Validate;

            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("InvoiceDate");
            message.Description.Should().Be(ValidationMessages.InvoiceDateRequired);
        }

        [Fact]
        public void UnpaidIncome_WithFutureInvoiceDate_ShouldFailValidation()
        {
            var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
            SystemClock.Provider = clock;

            try
            {
                var income = new IncomeBuilder()
                    .AsUnpaid(clock.TodayDate.AddDays(1))
                    .AddAmount(100m)
                    .Build();

                var result = income.Validate;

                result.Failed.Should().BeTrue();
                var message = result.Messages.Should().ContainSingle().Subject;
                message.Code.Should().Be("InvoiceDate");
                message.Description.Should().Be(ValidationMessages.InvoiceDateCantBeInFuture);
            }
            finally
            {
                SystemClock.Reset();
            }
        }

        [Fact]
        public void UnpaidIncome_WithDueDateBeforeInvoiceDate_ShouldFailValidation()
        {
            var invoiceDate = SystemClock.TodayDate.AddDays(-5);

            var income = new IncomeBuilder()
                .AsUnpaid(invoiceDate)
                .AddDueDate(invoiceDate.AddDays(-1))
                .AddAmount(100m)
                .Build();

            var result = income.Validate;

            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("DueDate");
            message.Description.Should().Be(ValidationMessages.DueDateBeforeInvoiceDate);
        }

        [Fact]
        public void UnpaidIncome_WithClientNameTooLong_ShouldFailValidation()
        {
            var maxLength = PropertyMaxLengths.GetMaxLength(PropertyType.IncomeClientName);
            var clientName = new string('a', maxLength + 1);

            var income = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddClientName(clientName)
                .AddAmount(100m)
                .Build();

            var result = income.Validate;

            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be(ClientNameTooLongCode);
            message.Description.Should().Be(string.Format(ValidationMessages.PropertyMaxLength, nameof(Domain.Financial.Income.ClientName), maxLength));
        }

        [Fact]
        public void UnpaidIncome_WithAReceivedDate_ShouldFailValidation()
        {
            var income = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddAmount(100m)
                .Build();

            income.SetDate(SystemClock.TodayDate);

            var result = income.Validate;

            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("Date");
            message.Description.Should().Be(ValidationMessages.UnpaidIncomeCantHaveReceivedDate);
        }

        [Fact]
        public void MarkAsPaid_WhenUnpaid_ShouldUseBackendDate_AndPreserveTheInvoiceDate()
        {
            var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 15, 23, 30, 0, TimeSpan.Zero));
            SystemClock.Provider = clock;

            try
            {
                var invoiceDate = new DateOnly(2026, 5, 20);
                var dueDate = new DateOnly(2026, 6, 1);
                var income = new IncomeBuilder()
                    .AsUnpaid(invoiceDate)
                    .AddClientName("ACME")
                    .AddDueDate(dueDate)
                    .AddAmount(100m)
                    .Build();

                income.MarkAsPaid();

                income.IsPaid.Should().BeTrue();
                income.Date.Should().Be(new DateOnly(2026, 6, 15), "the backend's current calendar date is recorded as received");
                income.InvoiceDate.Should().Be(invoiceDate, "the original invoice date is preserved");
                income.ClientName.Should().Be("ACME");
                income.DueDate.Should().Be(dueDate);
                income.Validate.Succeeded.Should().BeTrue();
            }
            finally
            {
                SystemClock.Reset();
            }
        }

        [Fact]
        public void MarkAsPaid_WhenAlreadyPaid_ShouldBeIdempotent()
        {
            var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
            SystemClock.Provider = clock;

            try
            {
                var income = new IncomeBuilder()
                    .AsUnpaid(new DateOnly(2026, 5, 20))
                    .AddAmount(100m)
                    .Build();

                income.MarkAsPaid();
                clock.Advance(TimeSpan.FromDays(3));
                income.MarkAsPaid();

                income.IsPaid.Should().BeTrue();
                income.Date.Should().Be(new DateOnly(2026, 6, 15), "a repeated mark-paid must not overwrite the received date");
                income.InvoiceDate.Should().Be(new DateOnly(2026, 5, 20));
            }
            finally
            {
                SystemClock.Reset();
            }
        }

        [Fact]
        public void ReversePayment_WhenPaidInvoice_ShouldClearReceivedDate_AndPreserveInvoiceFields()
        {
            var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
            SystemClock.Provider = clock;

            try
            {
                var invoiceDate = new DateOnly(2026, 5, 20);
                var dueDate = new DateOnly(2026, 6, 1);
                var income = new IncomeBuilder()
                    .AsUnpaid(invoiceDate)
                    .AddClientName("ACME")
                    .AddDueDate(dueDate)
                    .AddAmount(100m)
                    .Build();

                income.MarkAsPaid();
                income.ReversePayment();

                income.IsPaid.Should().BeFalse();
                income.Date.Should().Be(default(DateOnly), "a reversed payment is no longer received income");
                income.InvoiceDate.Should().Be(invoiceDate);
                income.ClientName.Should().Be("ACME");
                income.DueDate.Should().Be(dueDate);
                income.Validate.Succeeded.Should().BeTrue();
            }
            finally
            {
                SystemClock.Reset();
            }
        }

        [Fact]
        public void ReversePayment_WhenAlreadyUnpaid_ShouldBeIdempotent()
        {
            var invoiceDate = SystemClock.TodayDate.AddDays(-2);
            var income = new IncomeBuilder().AsUnpaid(invoiceDate).AddAmount(100m).Build();

            income.ReversePayment();

            income.IsPaid.Should().BeFalse();
            income.Date.Should().Be(default(DateOnly));
            income.InvoiceDate.Should().Be(invoiceDate);
            income.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void ReversePayment_WhenPaidIncomeHasNoInvoiceDate_ShouldProduceAnInvalidUnpaidState()
        {
            var income = new IncomeBuilder().AddAmount(100m).Build();

            income.ReversePayment();

            income.IsPaid.Should().BeFalse();
            income.Date.Should().Be(default(DateOnly));

            var result = income.Validate;
            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be("InvoiceDate");
            message.Description.Should().Be(ValidationMessages.InvoiceDateRequired);
        }

        [Fact]
        public void PaidIncome_WithInvoiceDateAfterReceivedDate_ShouldFailValidation()
        {
            var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
            SystemClock.Provider = clock;

            try
            {
                var income = new IncomeBuilder()
                    .AddInvoiceDate(new DateOnly(2026, 6, 11))
                    .AddAmount(100m)
                    .AddDate(new DateOnly(2026, 6, 10))
                    .Build();

                var result = income.Validate;

                result.Failed.Should().BeTrue();
                var message = result.Messages.Should().ContainSingle().Subject;
                message.Code.Should().Be("InvoiceDate");
                message.Description.Should().Be(ValidationMessages.InvoiceDateAfterReceivedDate);
            }
            finally
            {
                SystemClock.Reset();
            }
        }

        [Fact]
        public void PaidIncome_WithInvoiceMetadata_ShouldValidate()
        {
            var today = SystemClock.TodayDate;
            var income = new IncomeBuilder()
                .AddClientName("ACME")
                .AddInvoiceDate(today.AddDays(-3))
                .AddDueDate(today.AddDays(3))
                .AddAmount(100m)
                .Build();

            income.IsPaid.Should().BeTrue();
            income.Date.Should().Be(today);
            income.Validate.Succeeded.Should().BeTrue();
        }
    }
}
