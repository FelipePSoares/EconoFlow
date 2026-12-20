using System;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Common.Tests.FinancialProject;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FluentAssertions;

namespace EasyFinance.Domain.Tests.FinancialProject
{
    public class CompanyProjectTests
    {
        [Fact]
        public void NewProject_ShouldBePersonal()
        {
            var project = new ProjectBuilder().Build();

            project.IsCompany.Should().BeFalse("existing projects are personal");
            project.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void Constructor_WithIsCompanyTrue_ShouldCreateACompanyProject()
        {
            var project = new Project(name: "Company", preferredCurrency: "EUR", isCompany: true);

            project.IsCompany.Should().BeTrue();
            project.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void SetIsCompany_ShouldToggleTheFlag()
        {
            var project = new ProjectBuilder().Build();

            project.SetIsCompany(true);
            project.IsCompany.Should().BeTrue();

            project.SetIsCompany(false);
            project.IsCompany.Should().BeFalse();
        }

        [Fact]
        public void PersonalProject_WithAnUnpaidIncome_ShouldFailValidation()
        {
            var invoice = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddAmount(100m)
                .Build();
            var project = new ProjectBuilder().AddIncome(invoice).Build();

            var result = project.Validate;

            result.Failed.Should().BeTrue();
            var message = result.Messages.Should().ContainSingle().Subject;
            message.Code.Should().Be(nameof(Project.Incomes));
            message.Description.Should().Be(ValidationMessages.PersonalProjectCantHaveUnpaidIncomes);
        }

        [Fact]
        public void PersonalProject_WithAPaidIncome_ShouldValidate()
        {
            var income = new IncomeBuilder().AddAmount(100m).Build();
            var project = new ProjectBuilder().AddIncome(income).Build();

            project.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void CompanyProject_WithAnUnpaidInvoice_ShouldValidate()
        {
            var invoice = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddClientName("ACME")
                .AddAmount(100m)
                .Build();
            var project = new ProjectBuilder().AddIsCompany(true).AddIncome(invoice).Build();

            project.Validate.Succeeded.Should().BeTrue();
        }

        [Fact]
        public void CompanyProject_CanBeMarkedBackToPersonal_OnlyWhenNoUnpaidInvoiceRemains()
        {
            var invoice = new IncomeBuilder()
                .AsUnpaid(SystemClock.TodayDate.AddDays(-1))
                .AddAmount(100m)
                .Build();
            var project = new ProjectBuilder().AddIsCompany(true).AddIncome(invoice).Build();

            project.SetIsCompany(false);
            project.Validate.Failed.Should().BeTrue();

            invoice.SetDeleted();
            project.SetIsCompany(false);
            project.Validate.Succeeded.Should().BeTrue("a paid (or deleted) invoice does not block leaving company mode");
        }
    }
}
