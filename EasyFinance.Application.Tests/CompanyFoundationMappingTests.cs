using System;
using System.Linq;
using System.Text.Json;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Mappers;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Common.Tests.FinancialProject;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Newtonsoft.Json;
using Newtonsoft.Json.Converters;
using Newtonsoft.Json.Serialization;
using Xunit;

namespace EasyFinance.Application.Tests
{
    public class CompanyFoundationMappingTests
    {
        [Fact]
        public void ProjectToDTO_ShouldExposeIsCompany()
        {
            var project = new ProjectBuilder().AddIsCompany(true).Build();

            var dto = project.ToDTO();

            dto.IsCompany.Should().BeTrue();
        }

        [Fact]
        public void PaidInvoiceToDTO_ShouldExposeReceivedDateAndInvoiceMetadata()
        {
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-5);
            var dueDate = today.AddDays(5);
            var income = new IncomeBuilder()
                .AddClientName("ACME")
                .AddInvoiceDate(invoiceDate)
                .AddDueDate(dueDate)
                .AddAmount(100m)
                .AddDate(today)
                .Build();

            var dto = income.ToDTO();

            dto.Date.Should().Be(today, "Date remains the received/accounting date for paid records");
            dto.IsPaid.Should().BeTrue();
            dto.ClientName.Should().Be("ACME");
            dto.InvoiceDate.Should().Be(invoiceDate);
            dto.DueDate.Should().Be(dueDate);
            dto.Amount.Should().Be(100m);
        }

        [Fact]
        public void UnpaidIncome_ToDTO_ShouldThrowInsteadOfExposingItAsReceivedIncome()
        {
            var income = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddAmount(100m)
                .Build();

            var act = () => income.ToDTO();

            act.Should().Throw<InvalidOperationException>(
                "an unpaid invoice must be read through the company invoice DTO, never as a paid income with a received date");
        }

        [Fact]
        public void UnpaidIncome_ToRequestDTO_ShouldThrow()
        {
            var income = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddAmount(100m)
                .Build();

            var act = () => income.ToRequestDTO();

            act.Should().Throw<InvalidOperationException>(
                "the generic income PATCH must not be able to edit or settle an unpaid invoice");
        }

        [Fact]
        public void FromDTO_OnAnUnpaidIncome_ShouldThrowWithoutMutatingIt()
        {
            var income = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddName("Original")
                .AddAmount(100m)
                .Build();
            var request = new IncomeRequestDTO { Name = "Changed", Amount = 50m, Date = SystemClock.TodayDate };

            var act = () => request.FromDTO(income);

            act.Should().Throw<InvalidOperationException>();
            income.Name.Should().Be("Original");
            income.Amount.Should().Be(100m);
            income.InvoiceDate.Should().NotBeNull();
        }

        [Fact]
        public void FromDTO_OnAPaidIncome_ShouldKeepWorking()
        {
            var today = SystemClock.TodayDate;
            var income = new IncomeBuilder().AddName("Original").AddAmount(100m).Build();

            var result = new IncomeRequestDTO { Name = "Changed", Amount = 125m, Date = today }.FromDTO(income);

            // Existing mapper behaviour: the supplied income is mutated in place (what the
            // generic PATCH service persists) and a new paid income is returned as well.
            income.Name.Should().Be("Changed");
            income.Amount.Should().Be(125m);
            income.Date.Should().Be(today);
            income.IsPaid.Should().BeTrue();
            result.Name.Should().Be("Changed");
            result.IsPaid.Should().BeTrue();
        }

        [Fact]
        public void CompanyInvoiceResponseDto_ShouldSerializeWithTheDocumentedJsonNames()
        {
            var dto = new CompanyInvoiceResponseDTO
            {
                Id = Guid.NewGuid(),
                Name = "Invoice 1",
                Amount = 120m,
                ClientName = "ACME",
                InvoiceDate = new DateOnly(2026, 6, 1),
                DueDate = new DateOnly(2026, 6, 30),
                IsPaid = false,
                ReceivedDate = null,
                Status = CompanyInvoiceStatus.Overdue
            };

            var json = JsonConvert.SerializeObject(dto, ServerJsonSettings());
            using var document = JsonDocument.Parse(json);
            var names = document.RootElement.EnumerateObject().Select(property => property.Name).ToList();

            names.Should().BeEquivalentTo(
                "id", "name", "amount", "clientName", "invoiceDate", "dueDate", "isPaid", "receivedDate", "status");
            document.RootElement.GetProperty("status").GetString().Should().Be("Overdue");
            document.RootElement.GetProperty("receivedDate").ValueKind.Should().Be(JsonValueKind.Null);
        }

        [Fact]
        public void CompanyInvoiceRequestDto_ShouldSerializeWithTheDocumentedJsonNames()
        {
            var dto = new CompanyInvoiceRequestDTO
            {
                Name = "Invoice 1",
                Amount = 120m,
                ClientName = "ACME",
                InvoiceDate = new DateOnly(2026, 6, 1),
                DueDate = new DateOnly(2026, 6, 30)
            };

            var json = JsonConvert.SerializeObject(dto, ServerJsonSettings());
            using var document = JsonDocument.Parse(json);
            var names = document.RootElement.EnumerateObject().Select(property => property.Name).ToList();

            names.Should().BeEquivalentTo("name", "amount", "clientName", "invoiceDate", "dueDate");
        }

        [Fact]
        public void CompanyInvoiceSummaryResponseDto_ShouldSerializeWithTheDocumentedJsonNames()
        {
            var dto = new CompanyInvoiceSummaryResponseDTO
            {
                UnpaidCount = 2,
                UnpaidAmount = 300m,
                OverdueCount = 1,
                OverdueAmount = 100m,
                PaidCount = 4,
                AveragePaymentDays = 12.5m
            };

            var json = JsonConvert.SerializeObject(dto, ServerJsonSettings());
            using var document = JsonDocument.Parse(json);
            var names = document.RootElement.EnumerateObject().Select(property => property.Name).ToList();

            names.Should().BeEquivalentTo(
                "unpaidCount", "unpaidAmount", "overdueCount", "overdueAmount", "paidCount", "averagePaymentDays");
            document.RootElement.GetProperty("averagePaymentDays").GetDecimal().Should().Be(12.5m);
        }

        private static JsonSerializerSettings ServerJsonSettings() => new()
        {
            ContractResolver = new CamelCasePropertyNamesContractResolver(),
            Converters = { new StringEnumConverter() }
        };
    }
}
