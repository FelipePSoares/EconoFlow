using System;
using System.Linq;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;
using Xunit;

namespace EasyFinance.Application.Tests
{
    /// <summary>
    /// Locks the shared company-project contract: the domain surface that the workflow
    /// services call, the read-only fields exposed on the existing income/project DTOs,
    /// and the dedicated company DTOs the API and frontend agents build against.
    ///
    /// <para>
    /// These assertions are deliberately reflection-based. They compile before the
    /// contract exists, so the red run of the TDD cycle proves the contract is missing
    /// instead of only proving a test file failed to compile. The behaviour of the same
    /// fields is covered by the typed tests added alongside them.
    /// </para>
    /// </summary>
    public class CompanyProjectsContractTests
    {
        private const string FinancialDtoNamespace = "EasyFinance.Application.DTOs.Financial.";
        private const string FinancialProjectDtoNamespace = "EasyFinance.Application.DTOs.FinancialProject.";

        [Fact]
        public void Project_ShouldExposeCompanyFlagAndSetter()
        {
            var property = typeof(Project).GetProperty("IsCompany");

            property.Should().NotBeNull("a project must be markable as a company");
            property!.PropertyType.Should().Be(typeof(bool));
            property.SetMethod.Should().NotBeNull();
            property.SetMethod!.IsPublic.Should().BeFalse("the flag is mutated through SetIsCompany only");

            typeof(Project).GetMethod("SetIsCompany", [typeof(bool)]).Should().NotBeNull();
        }

        [Fact]
        public void Income_ShouldExposeInvoiceFieldsAndPaymentOperations()
        {
            typeof(Income).GetProperty("IsPaid").Should().NotBeNull();
            typeof(Income).GetProperty("IsPaid")!.PropertyType.Should().Be(typeof(bool));
            typeof(Income).GetProperty("IsPaid")!.SetMethod!.IsPublic.Should().BeFalse();

            typeof(Income).GetProperty("ClientName").Should().NotBeNull();
            typeof(Income).GetProperty("ClientName")!.PropertyType.Should().Be(typeof(string));
            typeof(Income).GetProperty("ClientName")!.SetMethod!.IsPublic.Should().BeFalse();

            typeof(Income).GetProperty("InvoiceDate").Should().NotBeNull();
            typeof(Income).GetProperty("InvoiceDate")!.PropertyType.Should().Be(typeof(DateOnly?));
            typeof(Income).GetProperty("InvoiceDate")!.SetMethod!.IsPublic.Should().BeFalse();

            typeof(Income).GetProperty("DueDate").Should().NotBeNull();
            typeof(Income).GetProperty("DueDate")!.PropertyType.Should().Be(typeof(DateOnly?));
            typeof(Income).GetProperty("DueDate")!.SetMethod!.IsPublic.Should().BeFalse();

            typeof(Income).GetMethod("SetClientName", [typeof(string)]).Should().NotBeNull();
            typeof(Income).GetMethod("SetInvoiceDate", [typeof(DateOnly?)]).Should().NotBeNull();
            typeof(Income).GetMethod("SetDueDate", [typeof(DateOnly?)]).Should().NotBeNull();
            typeof(Income).GetMethod("MarkAsPaid", Type.EmptyTypes).Should().NotBeNull();
            typeof(Income).GetMethod("ReversePayment", Type.EmptyTypes).Should().NotBeNull();
        }

        [Fact]
        public void Income_ShouldBeConstructibleAsUnpaidWithInvoiceMetadata()
        {
            var constructor = typeof(Income).GetConstructors()
                .Should().ContainSingle(c => c.GetParameters().Select(p => p.Name).Contains("isPaid")).Subject;

            var parameters = constructor.GetParameters();
            parameters.Single(p => p.Name == "isPaid").ParameterType.Should().Be(typeof(bool));
            parameters.Single(p => p.Name == "isPaid").HasDefaultValue.Should().BeTrue();
            parameters.Single(p => p.Name == "isPaid").DefaultValue.Should().Be(true);
            parameters.Single(p => p.Name == "clientName").ParameterType.Should().Be(typeof(string));
            parameters.Single(p => p.Name == "invoiceDate").ParameterType.Should().Be(typeof(DateOnly?));
            parameters.Single(p => p.Name == "dueDate").ParameterType.Should().Be(typeof(DateOnly?));
        }

        [Fact]
        public void GenericIncomeRequest_ShouldNotExposePaymentOrInvoiceFields()
        {
            var names = typeof(IncomeRequestDTO).GetProperties().Select(p => p.Name).ToList();

            names.Should().NotContain("IsPaid", "generic income PATCH must not settle payment");
            names.Should().NotContain("ClientName");
            names.Should().NotContain("InvoiceDate");
            names.Should().NotContain("DueDate");
            names.Should().NotContain("ReceivedDate");
        }

        [Fact]
        public void GenericProjectRequest_ShouldNotExposeCompanyFlag()
        {
            var names = typeof(ProjectRequestDTO).GetProperties().Select(p => p.Name).ToList();

            names.Should().NotContain("IsCompany", "company status is changed through its dedicated route only");
        }

        [Fact]
        public void ExistingResponses_ShouldExposeReadOnlyCompanyMetadata()
        {
            typeof(ProjectResponseDTO).GetProperty("IsCompany").Should().NotBeNull();
            typeof(ProjectResponseDTO).GetProperty("IsCompany")!.PropertyType.Should().Be(typeof(bool));

            typeof(IncomeResponseDTO).GetProperty("IsPaid").Should().NotBeNull();
            typeof(IncomeResponseDTO).GetProperty("IsPaid")!.PropertyType.Should().Be(typeof(bool));
            typeof(IncomeResponseDTO).GetProperty("ClientName").Should().NotBeNull();
            typeof(IncomeResponseDTO).GetProperty("InvoiceDate")!.PropertyType.Should().Be(typeof(DateOnly?));
            typeof(IncomeResponseDTO).GetProperty("DueDate")!.PropertyType.Should().Be(typeof(DateOnly?));
        }

        [Fact]
        public void CompanyProjectRequestDto_ShouldOnlyCarryIsCompany()
        {
            var type = typeof(IncomeRequestDTO).Assembly.GetType(FinancialProjectDtoNamespace + "CompanyProjectRequestDTO");

            type.Should().NotBeNull();
            type!.GetProperties().Select(p => p.Name).Should().BeEquivalentTo("IsCompany");
            type.GetProperty("IsCompany")!.PropertyType.Should().Be(typeof(bool));
        }

        [Fact]
        public void CompanyInvoiceRequestDto_ShouldCarryOnlyTheEditableInvoiceFields()
        {
            var type = typeof(IncomeRequestDTO).Assembly.GetType(FinancialDtoNamespace + "CompanyInvoiceRequestDTO");

            type.Should().NotBeNull();
            type!.GetProperties().Select(p => p.Name).Should().BeEquivalentTo(
                "Name", "Amount", "ClientName", "InvoiceDate", "DueDate");

            type.GetProperty("Name")!.PropertyType.Should().Be(typeof(string));
            type.GetProperty("Amount")!.PropertyType.Should().Be(typeof(decimal));
            type.GetProperty("ClientName")!.PropertyType.Should().Be(typeof(string));
            type.GetProperty("InvoiceDate")!.PropertyType.Should().Be(typeof(DateOnly));
            type.GetProperty("DueDate")!.PropertyType.Should().Be(typeof(DateOnly?));
        }

        [Fact]
        public void CompanyInvoiceResponseDto_ShouldCarryStatusAndReceivedDate()
        {
            var assembly = typeof(IncomeRequestDTO).Assembly;
            var type = assembly.GetType(FinancialDtoNamespace + "CompanyInvoiceResponseDTO");
            var statusType = assembly.GetType(FinancialDtoNamespace + "CompanyInvoiceStatus");

            type.Should().NotBeNull();
            statusType.Should().NotBeNull();
            statusType!.IsEnum.Should().BeTrue();
            Enum.GetNames(statusType).Should().BeEquivalentTo("Unpaid", "Overdue", "Paid");

            type!.GetProperties().Select(p => p.Name).Should().BeEquivalentTo(
                "Id", "Name", "Amount", "ClientName", "InvoiceDate", "DueDate", "IsPaid", "ReceivedDate", "Status");

            type.GetProperty("Id")!.PropertyType.Should().Be(typeof(Guid));
            type.GetProperty("ClientName")!.PropertyType.Should().Be(typeof(string));
            type.GetProperty("InvoiceDate")!.PropertyType.Should().Be(typeof(DateOnly));
            type.GetProperty("DueDate")!.PropertyType.Should().Be(typeof(DateOnly?));
            type.GetProperty("IsPaid")!.PropertyType.Should().Be(typeof(bool));
            type.GetProperty("ReceivedDate")!.PropertyType.Should().Be(typeof(DateOnly?),
                "an unpaid invoice must never expose a received date");
            type.GetProperty("Status")!.PropertyType.Should().Be(statusType);
        }

        [Fact]
        public void CompanyInvoiceSummaryResponseDto_ShouldCarryTheSummaryContract()
        {
            var type = typeof(IncomeRequestDTO).Assembly.GetType(FinancialDtoNamespace + "CompanyInvoiceSummaryResponseDTO");

            type.Should().NotBeNull();
            type!.GetProperties().Select(p => p.Name).Should().BeEquivalentTo(
                "UnpaidCount", "UnpaidAmount", "OverdueCount", "OverdueAmount", "PaidCount", "AveragePaymentDays");

            type.GetProperty("UnpaidCount")!.PropertyType.Should().Be(typeof(int));
            type.GetProperty("UnpaidAmount")!.PropertyType.Should().Be(typeof(decimal));
            type.GetProperty("OverdueCount")!.PropertyType.Should().Be(typeof(int));
            type.GetProperty("OverdueAmount")!.PropertyType.Should().Be(typeof(decimal));
            type.GetProperty("PaidCount")!.PropertyType.Should().Be(typeof(int));
            type.GetProperty("AveragePaymentDays")!.PropertyType.Should().Be(typeof(decimal?));
        }

        [Fact]
        public void CompanyFoundation_ShouldHaveItsValidationMessages()
        {
            foreach (var key in new[]
            {
                "InvoiceDateRequired",
                "InvoiceDateCantBeInFuture",
                "InvoiceDateAfterReceivedDate",
                "DueDateBeforeInvoiceDate",
                "UnpaidIncomeCantHaveReceivedDate",
                "PersonalProjectCantHaveUnpaidIncomes"
            })
            {
                typeof(ValidationMessages).GetProperty(key).Should().NotBeNull($"validation message {key} is part of the contract");
            }
        }

        [Fact]
        public void ClientName_ShouldHaveItsOwnConfiguredMaximumLength()
        {
            Enum.GetNames(typeof(PropertyType)).Should().Contain("IncomeClientName");
            var propertyType = (PropertyType)Enum.Parse(typeof(PropertyType), "IncomeClientName");

            PropertyMaxLengths.GetMaxLength(propertyType).Should().Be(150);
        }
    }
}
