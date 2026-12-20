using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Application.Features.CompanyInvoiceService;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Application.Features.ProjectService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace EasyFinance.Application.Tests
{
    [Collection("Sequential")]
    public class CompanyReviewRegressionTests : CompanyTestBase
    {
        public CompanyReviewRegressionTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task SetCompanyAsync_ShouldSucceedWhenAnExistingPaidIncomeIsOlderThanFiveYears()
        {
            await SeedPaidIncomeOlderThanFiveYearsAsync();

            using var scope = this.serviceProvider.CreateScope();
            var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();

            var result = await projectService.SetCompanyAsync(
                this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = true });

            result.Succeeded.Should().BeTrue();
            result.Data.IsCompany.Should().BeTrue();
        }

        [Fact]
        public async Task CreateInvoiceAsync_ShouldSucceedWhenACompanyHasAPaidIncomeOlderThanFiveYears()
        {
            await SeedPaidIncomeOlderThanFiveYearsAsync();

            using (var scope = this.serviceProvider.CreateScope())
            {
                var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
                var project = await unitOfWork.ProjectRepository
                    .Trackable()
                    .FirstAsync(p => p.Id == this.project1.Id);
                project.SetIsCompany(true);
                await unitOfWork.CommitAsync();
            }

            using (var scope = this.serviceProvider.CreateScope())
            {
                var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
                var result = await service.CreateAsync(
                    this.user1,
                    this.project1.Id,
                    new CompanyInvoiceRequestDTO
                    {
                        Name = "New invoice",
                        Amount = 100m,
                        InvoiceDate = SystemClock.TodayDate
                    });

                result.Succeeded.Should().BeTrue();
            }
        }

        [Fact]
        public async Task PayingAnInvoice_ShouldStillWorkAfterItsCreatorWasDisabled()
        {
            var invoice = await SeedInvoiceAsync(
                this.project1.Id,
                "Invoice from a former colleague",
                100m,
                SystemClock.TodayDate,
                isPaid: false,
                createdBy: this.user1);

            using (var scope = this.serviceProvider.CreateScope())
            {
                var userManager = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
                var creator = await userManager.FindByIdAsync(this.user1.Id.ToString());
                creator.Should().NotBeNull();
                creator.SetEnabled(false);
                (await userManager.UpdateAsync(creator)).Succeeded.Should().BeTrue();
            }

            using (var scope = this.serviceProvider.CreateScope())
            {
                var service = scope.ServiceProvider.GetRequiredService<ICompanyInvoiceService>();
                var result = await service.PayAsync(this.project1.Id, invoice.Id);

                result.Succeeded.Should().BeTrue();
                result.Data.IsPaid.Should().BeTrue();
                result.Data.ReceivedDate.Should().Be(SystemClock.TodayDate);
            }
        }

        [Fact]
        public async Task GenericIncomeAccess_ShouldNotReachAnIncomeThroughAnotherProject()
        {
            var invoice = await SeedInvoiceAsync(
                this.project1.Id,
                "Income belonging to project one",
                100m,
                SystemClock.TodayDate,
                isPaid: true,
                receivedDate: SystemClock.TodayDate);

            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();

            Action read = () => incomeService.GetById(this.project2.Id, invoice.Id);
            read.Should().Throw<KeyNotFoundException>();

            Func<Task> delete = () => incomeService.DeleteAsync(this.project2.Id, invoice.Id);
            await delete.Should().ThrowAsync<KeyNotFoundException>();

            Func<Task> restore = () => incomeService.RestoreAsync(this.project2.Id, invoice.Id);
            await restore.Should().ThrowAsync<KeyNotFoundException>();

            var persisted = await scope.ServiceProvider.GetRequiredService<IUnitOfWork>()
                .IncomeRepository.NoTrackable()
                .FirstAsync(i => i.Id == invoice.Id);
            persisted.IsDeleted.Should().BeFalse();
        }

        [Fact]
        public async Task PatchingAPaidInvoice_ShouldStillWorkAfterItsCreatorWasDisabled()
        {
            var invoice = await SeedInvoiceAsync(
                this.project1.Id,
                "Invoice to correct",
                100m,
                SystemClock.TodayDate,
                isPaid: true,
                receivedDate: SystemClock.TodayDate,
                createdBy: this.user1);
            await DisableUserAsync(this.user1.Id);
            var patch = new JsonPatchDocument<IncomeRequestDTO>();
            patch.Replace(income => income.Name, "Corrected invoice name");

            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var result = await incomeService.UpdateAsync(
                this.user2,
                this.project1.Id,
                invoice.Id,
                patch);

            result.Succeeded.Should().BeTrue();
            result.Data.Name.Should().Be("Corrected invoice name");
        }

        [Fact]
        public async Task CreatingPaidIncome_ShouldSucceedWhenTheProjectAlreadyHasAHistoricalIncome()
        {
            await SeedPaidIncomeOlderThanFiveYearsAsync();

            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var result = await incomeService.CreateAsync(
                this.user1,
                this.project1.Id,
                new IncomeRequestDTO
                {
                    Name = "Current income",
                    Date = SystemClock.TodayDate,
                    Amount = 100m
                });

            result.Succeeded.Should().BeTrue();
        }

        [Fact]
        public async Task CreatingPaidIncome_ShouldSucceedWhenAnotherIncomeHasADisabledCreator()
        {
            await SeedInvoiceAsync(
                this.project1.Id,
                "Invoice from a disabled colleague",
                100m,
                SystemClock.TodayDate,
                isPaid: true,
                receivedDate: SystemClock.TodayDate,
                createdBy: this.user2);
            await DisableUserAsync(this.user2.Id);

            using var scope = this.serviceProvider.CreateScope();
            var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
            var result = await incomeService.CreateAsync(
                this.user1,
                this.project1.Id,
                new IncomeRequestDTO
                {
                    Name = "Current income",
                    Date = SystemClock.TodayDate,
                    Amount = 100m
                });

            result.Succeeded.Should().BeTrue();
        }

        [Fact]
        public async Task RestoringIncome_ShouldFailWhenItsProjectIsArchived()
        {
            var invoice = await SeedInvoiceAsync(
                this.project1.Id,
                "Income in an archived project",
                100m,
                SystemClock.TodayDate,
                isPaid: true,
                receivedDate: SystemClock.TodayDate);
            await SoftDeleteInvoiceAsync(invoice.Id);

            using (var scope = this.serviceProvider.CreateScope())
            {
                var projectService = scope.ServiceProvider.GetRequiredService<IProjectService>();
                (await projectService.ArchiveAsync(this.project1.Id)).Succeeded.Should().BeTrue();
            }

            using (var scope = this.serviceProvider.CreateScope())
            {
                var incomeService = scope.ServiceProvider.GetRequiredService<IIncomeService>();
                Func<Task> restore = () => incomeService.RestoreAsync(this.project1.Id, invoice.Id);

                await restore.Should().ThrowAsync<KeyNotFoundException>();

                var persisted = await scope.ServiceProvider.GetRequiredService<IUnitOfWork>()
                    .IncomeRepository.NoTrackable()
                    .IgnoreQueryFilters()
                    .FirstAsync(i => i.Id == invoice.Id);
                persisted.IsDeleted.Should().BeTrue();
            }
        }

        private async Task DisableUserAsync(Guid userId)
        {
            using var scope = this.serviceProvider.CreateScope();
            var userManager = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            var user = await userManager.FindByIdAsync(userId.ToString());
            user.Should().NotBeNull();
            user.SetEnabled(false);
            (await userManager.UpdateAsync(user)).Succeeded.Should().BeTrue();
        }

        private async Task SeedPaidIncomeOlderThanFiveYearsAsync()
        {
            var oldClock = new FakeTimeProvider(new DateTimeOffset(new DateTime(2020, 1, 15), TimeSpan.Zero));
            SystemClock.Provider = oldClock;

            try
            {
                using var scope = this.serviceProvider.CreateScope();
                var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
                var project = await unitOfWork.ProjectRepository
                    .Trackable()
                    .Include(p => p.Incomes)
                    .FirstAsync(p => p.Id == this.project1.Id);
                var legacyIncome = new Income(
                    name: "Legacy income",
                    date: new DateOnly(2020, 1, 1),
                    amount: 500m,
                    createdBy: this.user1);

                project.AddIncome(legacyIncome);
                unitOfWork.IncomeRepository.InsertOrUpdate(legacyIncome).Succeeded.Should().BeTrue();
                await unitOfWork.CommitAsync();
            }
            finally
            {
                SystemClock.Reset();
            }
        }
    }
}
