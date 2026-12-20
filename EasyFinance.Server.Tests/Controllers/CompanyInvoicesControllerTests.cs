using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.CompanyInvoiceService;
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
    public class CompanyInvoicesControllerTests : CompanyTestBase
    {
        public CompanyInvoicesControllerTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task Create_ShouldReturnCreatedWithLocationToTheGetByIdRoute()
        {
            using var scope = this.serviceProvider.CreateScope();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var controller = BuildController(scope.ServiceProvider);
            var dto = Request("Website redesign", 1200m, SystemClock.TodayDate.AddDays(-1),
                SystemClock.TodayDate.AddDays(5), "ACME");

            var result = await controller.Create(this.project1.Id, dto);

            var created = result.ShouldBeOfType<CreatedAtActionResult>();
            created.StatusCode.ShouldBe(StatusCodes.Status201Created);
            created.ActionName.ShouldBe(nameof(CompanyInvoicesController.GetById));
            created.RouteValues.ShouldNotBeNull();
            created.RouteValues!["projectId"].ShouldBe(this.project1.Id);
            var invoice = created.Value.ShouldBeOfType<CompanyInvoiceResponseDTO>();
            invoice.Id.ShouldNotBe(Guid.Empty);
            created.RouteValues["incomeId"].ShouldBe(invoice.Id);
            created.Value.ShouldBeSameAs(invoice);
            invoice.IsPaid.ShouldBeFalse();
            invoice.ReceivedDate.ShouldBeNull();
            invoice.Status.ShouldBe(CompanyInvoiceStatus.Unpaid);
            invoice.Name.ShouldBe("Website redesign");
            invoice.Amount.ShouldBe(1200m);
            invoice.ClientName.ShouldBe("ACME");
        }

        [Fact]
        public async Task GetAll_GetById_Update_ShouldReturnOkWithTheInvoice()
        {
            using var scope = this.serviceProvider.CreateScope();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var controller = BuildController(scope.ServiceProvider);
            var created = await CreateInvoiceAsync(controller, "Original", 100m);

            var all = await controller.GetAll(this.project1.Id);
            var allResult = all.ShouldBeOfType<ObjectResult>();
            allResult.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var list = allResult.Value.ShouldBeAssignableTo<ICollection<CompanyInvoiceResponseDTO>>();
            list.ShouldNotBeNull();
            list!.ShouldContain(invoice => invoice.Id == created.Id);

            var getById = await controller.GetById(this.project1.Id, created.Id);
            var getResult = getById.ShouldBeOfType<ObjectResult>();
            getResult.StatusCode.ShouldBe(StatusCodes.Status200OK);
            getResult.Value.ShouldBeOfType<CompanyInvoiceResponseDTO>().Id.ShouldBe(created.Id);

            var update = await controller.Update(this.project1.Id, created.Id,
                Request("Updated", 250m, SystemClock.TodayDate.AddDays(-2), null, "New client"));
            var updateResult = update.ShouldBeOfType<ObjectResult>();
            updateResult.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var updated = updateResult.Value.ShouldBeOfType<CompanyInvoiceResponseDTO>();
            updated.Name.ShouldBe("Updated");
            updated.Amount.ShouldBe(250m);
            updated.ClientName.ShouldBe("New client");
            updated.IsPaid.ShouldBeFalse();
        }

        [Fact]
        public async Task Delete_ShouldReturnNoContentAndRemoveTheInvoiceFromTheList()
        {
            using var scope = this.serviceProvider.CreateScope();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var controller = BuildController(scope.ServiceProvider);
            var created = await CreateInvoiceAsync(controller, "Invoice", 100m);

            var result = await controller.DeleteAsync(this.project1.Id, created.Id);

            var statusCodeResult = result.ShouldBeAssignableTo<IStatusCodeActionResult>();
            statusCodeResult!.StatusCode.ShouldBe(StatusCodes.Status204NoContent);
            var list = ((ObjectResult)await controller.GetAll(this.project1.Id)).Value
                .ShouldBeAssignableTo<ICollection<CompanyInvoiceResponseDTO>>();
            list.ShouldNotContain(invoice => invoice.Id == created.Id);
            await Should.ThrowAsync<KeyNotFoundException>(() => controller.GetById(this.project1.Id, created.Id));
        }

        [Fact]
        public async Task Pay_And_Reverse_ShouldReturnOkWithTheUpdatedInvoice()
        {
            using var scope = this.serviceProvider.CreateScope();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var controller = BuildController(scope.ServiceProvider);
            var created = await CreateInvoiceAsync(controller, "Invoice", 100m);

            var paidResult = await controller.Pay(this.project1.Id, created.Id);
            var paid = paidResult.ShouldBeOfType<ObjectResult>();
            paid.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var paidInvoice = paid.Value.ShouldBeOfType<CompanyInvoiceResponseDTO>();
            paidInvoice.IsPaid.ShouldBeTrue();
            paidInvoice.ReceivedDate.ShouldBe(SystemClock.TodayDate);
            paidInvoice.Status.ShouldBe(CompanyInvoiceStatus.Paid);

            var reversedResult = await controller.Reverse(this.project1.Id, created.Id);
            var reversed = reversedResult.ShouldBeOfType<ObjectResult>();
            reversed.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var reversedInvoice = reversed.Value.ShouldBeOfType<CompanyInvoiceResponseDTO>();
            reversedInvoice.IsPaid.ShouldBeFalse();
            reversedInvoice.ReceivedDate.ShouldBeNull();
            reversedInvoice.InvoiceDate.ShouldBe(created.InvoiceDate);
        }

        [Fact]
        public async Task Summary_ShouldReturnOkWithTheDerivedSummary()
        {
            using var scope = this.serviceProvider.CreateScope();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            var controller = BuildController(scope.ServiceProvider);
            var created = await CreateInvoiceAsync(controller, "Invoice", 100m);
            await controller.Pay(this.project1.Id, created.Id);

            var result = await controller.GetSummary(this.project1.Id);

            var objectResult = result.ShouldBeOfType<ObjectResult>();
            objectResult.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var summary = objectResult.Value.ShouldBeOfType<CompanyInvoiceSummaryResponseDTO>();
            summary.PaidCount.ShouldBe(1);
            summary.UnpaidCount.ShouldBe(0);
            summary.UnpaidAmount.ShouldBe(0m);
            summary.AveragePaymentDays.ShouldNotBeNull();
        }

        [Fact]
        public async Task Create_OnAPersonalProject_ShouldReturnBadRequestWithTheErrorsShape()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);

            var result = await controller.Create(this.project1.Id,
                Request("Not allowed", 100m, SystemClock.TodayDate.AddDays(-1)));

            var badRequest = result.ShouldBeOfType<BadRequestObjectResult>();
            badRequest.StatusCode.ShouldBe(StatusCodes.Status400BadRequest);
            using var document = JsonDocument.Parse(JsonSerializer.Serialize(badRequest.Value));
            document.RootElement.GetProperty("errors").ValueKind.ShouldBe(JsonValueKind.Object);
        }

        [Fact]
        public async Task GetById_ForAForeignOrNonInvoiceRecord_ShouldBeNotFound()
        {
            using var scope = this.serviceProvider.CreateScope();
            await MarkProjectAsCompanyAsync(this.project1.Id);
            await MarkProjectAsCompanyAsync(this.project2.Id);
            var controller = BuildController(scope.ServiceProvider);
            var foreign = await SeedInvoiceAsync(this.project2.Id, "Foreign", 100m,
                SystemClock.TodayDate.AddDays(-1));
            var nonInvoice = this.project1.Incomes.First().Id;

            await Should.ThrowAsync<KeyNotFoundException>(() => controller.GetById(this.project1.Id, foreign.Id));
            await Should.ThrowAsync<KeyNotFoundException>(() => controller.GetById(this.project1.Id, nonInvoice));
            await Should.ThrowAsync<KeyNotFoundException>(() => controller.GetById(this.project1.Id, Guid.NewGuid()));
        }

        private static CompanyInvoiceRequestDTO Request(
            string name,
            decimal amount,
            DateOnly invoiceDate,
            DateOnly? dueDate = null,
            string? clientName = null)
            => new()
            {
                Name = name,
                Amount = amount,
                InvoiceDate = invoiceDate,
                DueDate = dueDate,
                ClientName = clientName
            };

        private async Task<CompanyInvoiceResponseDTO> CreateInvoiceAsync(
            CompanyInvoicesController controller,
            string name,
            decimal amount)
        {
            var result = await controller.Create(this.project1.Id,
                Request(name, amount, SystemClock.TodayDate.AddDays(-1)));
            var created = result.ShouldBeOfType<CreatedAtActionResult>();
            return created.Value.ShouldBeOfType<CompanyInvoiceResponseDTO>();
        }

        private CompanyInvoicesController BuildController(IServiceProvider scopedServices)
        {
            var userManager = scopedServices.GetRequiredService<UserManager<User>>();
            return new CompanyInvoicesController(
                scopedServices.GetRequiredService<ICompanyInvoiceService>(),
                userManager)
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = new ClaimsPrincipal(new ClaimsIdentity(
                        [
                            new Claim(ClaimTypes.NameIdentifier, this.user1.Id.ToString())
                        ]))
                    }
                }
            };
        }
    }
}
