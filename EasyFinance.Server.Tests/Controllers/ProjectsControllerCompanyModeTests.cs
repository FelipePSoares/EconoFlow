using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Application.Features.AccessControlService;
using EasyFinance.Application.Features.CategoryService;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Application.Features.ProjectService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Shared;
using EasyFinance.Server.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;

namespace EasyFinance.Server.Tests.Controllers
{
    [Collection("Sequential")]
    public class ProjectsControllerCompanyModeTests : CompanyTestBase
    {
        public ProjectsControllerCompanyModeTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task SetCompanyAsync_ShouldReturnOkWithTheProjectResponse()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);

            var result = await controller.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = true });

            var objectResult = result.ShouldBeOfType<ObjectResult>();
            objectResult.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var project = objectResult.Value.ShouldBeOfType<ProjectResponseDTO>();
            project.Id.ShouldBe(this.project1.Id);
            project.IsCompany.ShouldBeTrue();

            var again = await controller.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = true });
            again.ShouldBeOfType<ObjectResult>().StatusCode.ShouldBe(StatusCodes.Status200OK);
        }

        [Fact]
        public async Task SetCompanyAsync_FalseWithUnpaidInvoices_ShouldReturnBadRequestWithTheErrorsShape()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);
            await MarkProjectAsCompanyAsync(this.project1.Id);
            await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 100m, SystemClock.TodayDate.AddDays(-1));

            var result = await controller.SetCompanyAsync(this.project1.Id,
                new CompanyProjectRequestDTO { IsCompany = false });

            var badRequest = result.ShouldBeOfType<BadRequestObjectResult>();
            badRequest.StatusCode.ShouldBe(StatusCodes.Status400BadRequest);
            using var document = JsonDocument.Parse(JsonSerializer.Serialize(badRequest.Value));
            var errors = document.RootElement.GetProperty("errors");
            errors.TryGetProperty("Incomes", out _).ShouldBeTrue();
        }

        [Fact]
        public async Task YearSummary_TotalEarned_ShouldOnlyCountPaidIncomes()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);
            var today = SystemClock.TodayDate;

            var before = await GetYearSummaryAsync(controller, today.Year);

            await MarkProjectAsCompanyAsync(this.project1.Id);
            await SeedInvoiceAsync(this.project1.Id, "Paid invoice", 1000m, today.AddDays(-2),
                isPaid: true, receivedDate: today);
            await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 500m, today.AddDays(-1));

            var after = await GetYearSummaryAsync(controller, today.Year);
            var sentinelYear = await GetYearSummaryAsync(controller, 1);

            after.TotalEarned.ShouldBe(before.TotalEarned + 1000m,
                "a paid invoice counts as earned income while an unpaid invoice does not");
            sentinelYear.TotalEarned.ShouldBe(0m,
                "the unpaid invoice date sentinel is year 1 and must not leak into that year's summary");
        }

        private async Task<YearSummary> GetYearSummaryAsync(ProjectsController controller, int year)
        {
            var result = await controller.Get(this.project1.Id, year);

            var statusCodeResult = result.ShouldBeAssignableTo<IStatusCodeActionResult>();
            statusCodeResult!.StatusCode.ShouldBe(StatusCodes.Status200OK);
            using var document = JsonDocument.Parse(JsonSerializer.Serialize(
                result.ShouldBeAssignableTo<ObjectResult>().Value));
            var root = document.RootElement;
            return new YearSummary(
                root.GetProperty("TotalBudget").GetDecimal(),
                root.GetProperty("TotalSpend").GetDecimal(),
                root.GetProperty("TotalOverspend").GetDecimal(),
                root.GetProperty("TotalRemaining").GetDecimal(),
                root.GetProperty("TotalEarned").GetDecimal());
        }

        private ProjectsController BuildController(IServiceProvider scopedServices)
        {
            return new ProjectsController(
                scopedServices.GetRequiredService<IProjectService>(),
                scopedServices.GetRequiredService<ICategoryService>(),
                scopedServices.GetRequiredService<IIncomeService>(),
                scopedServices.GetRequiredService<IAccessControlService>(),
                scopedServices.GetRequiredService<UserManager<User>>())
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = new ClaimsPrincipal(new ClaimsIdentity(new List<Claim>
                        {
                            new(ClaimTypes.NameIdentifier, this.user1.Id.ToString())
                        }))
                    }
                }
            };
        }

        private sealed record YearSummary(
            decimal TotalBudget,
            decimal TotalSpend,
            decimal TotalOverspend,
            decimal TotalRemaining,
            decimal TotalEarned);
    }
}
