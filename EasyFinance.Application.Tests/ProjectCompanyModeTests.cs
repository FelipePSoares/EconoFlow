using System;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Application.Features.ProjectService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    [Collection("Sequential")]
    public class ProjectCompanyModeTests : CompanyTestBase
    {
        public ProjectCompanyModeTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task SetCompanyAsync_True_ShouldMarkTheProjectAsCompanyAndBeIdempotent()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var first = await projectService.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = true });
            var second = await projectService.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = true });

            first.Succeeded.Should().BeTrue(string.Join("; ", first.Messages.Select(message => $"{message.Code}: {message.Description}")));
            first.Data.Id.Should().Be(this.project1.Id);
            first.Data.IsCompany.Should().BeTrue();
            second.Succeeded.Should().BeTrue();
            second.Data.IsCompany.Should().BeTrue();

            var persisted = await unitOfWork.ProjectRepository.NoTrackable().FirstAsync(p => p.Id == this.project1.Id);
            persisted.IsCompany.Should().BeTrue();
            (await unitOfWork.ProjectRepository.NoTrackable().FirstAsync(p => p.Id == this.project2.Id))
                .IsCompany.Should().BeFalse();
        }

        [Fact]
        public async Task SetCompanyAsync_False_OnAPersonalProject_ShouldBeIdempotent()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            var result = await projectService.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = false });

            result.Succeeded.Should().BeTrue();
            result.Data.IsCompany.Should().BeFalse();
            (await unitOfWork.ProjectRepository.NoTrackable().FirstAsync(p => p.Id == this.project1.Id))
                .IsCompany.Should().BeFalse();
        }

        [Fact]
        public async Task SetCompanyAsync_False_WithANonDeletedUnpaidInvoice_ShouldReturnABusinessErrorAndStayCompany()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 100m,
                SystemClock.TodayDate.AddDays(-1));

            var result = await projectService.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = false });

            result.Succeeded.Should().BeFalse();
            result.Messages.Should().Contain(message => message.Code == nameof(Project.Incomes));

            var persistedProject = await unitOfWork.ProjectRepository.NoTrackable().FirstAsync(p => p.Id == this.project1.Id);
            persistedProject.IsCompany.Should().BeTrue();

            var persistedInvoice = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == unpaidInvoice.Id);
            persistedInvoice.IsPaid.Should().BeFalse();
            persistedInvoice.IsDeleted.Should().BeFalse();
        }

        [Fact]
        public async Task SetCompanyAsync_False_WithOnlyPaidInvoices_ShouldRevertAndPreserveTheirMetadata()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var today = SystemClock.TodayDate;
            var invoiceDate = today.AddDays(-3);
            var dueDate = today.AddDays(2);
            var paidInvoice = await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 100m, invoiceDate,
                dueDate: dueDate, clientName: "ACME", isPaid: true, receivedDate: today);

            var result = await projectService.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = false });

            result.Succeeded.Should().BeTrue();
            result.Data.IsCompany.Should().BeFalse();

            var persistedProject = await unitOfWork.ProjectRepository.NoTrackable().FirstAsync(p => p.Id == this.project1.Id);
            persistedProject.IsCompany.Should().BeFalse();

            var persistedInvoice = await unitOfWork.IncomeRepository.NoTrackable().FirstAsync(i => i.Id == paidInvoice.Id);
            persistedInvoice.IsPaid.Should().BeTrue();
            persistedInvoice.Date.Should().Be(today);
            persistedInvoice.InvoiceDate.Should().Be(invoiceDate);
            persistedInvoice.DueDate.Should().Be(dueDate);
            persistedInvoice.ClientName.Should().Be("ACME");
        }

        [Fact]
        public async Task SetCompanyAsync_False_WithOnlySoftDeletedUnpaidInvoices_ShouldRevert()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Deleted unpaid invoice", 100m,
                SystemClock.TodayDate.AddDays(-1));
            await SoftDeleteInvoiceAsync(unpaidInvoice.Id);

            var result = await projectService.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = false });

            result.Succeeded.Should().BeTrue();
            result.Data.IsCompany.Should().BeFalse();
            (await unitOfWork.ProjectRepository.NoTrackable().FirstAsync(p => p.Id == this.project1.Id))
                .IsCompany.Should().BeFalse();
            var persistedInvoice = await unitOfWork.IncomeRepository.NoTrackable()
                .IgnoreQueryFilters()
                .FirstAsync(i => i.Id == unpaidInvoice.Id);
            persistedInvoice.IsDeleted.Should().BeTrue();
        }

        [Fact]
        public async Task SetCompanyAsync_MissingProject_ShouldThrowProjectNotFound()
        {
            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();

            Func<Task> action = () => projectService.SetCompanyAsync(Guid.NewGuid(),
                new CompanyProjectRequestDTO { IsCompany = true });

            await action.Should().ThrowAsync<KeyNotFoundException>();
        }
    }
}
