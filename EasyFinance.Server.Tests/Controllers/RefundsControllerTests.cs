using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.ExpenseService;
using EasyFinance.Application.Features.RefundService;
using EasyFinance.Common.Tests;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Shared;
using EasyFinance.Server.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.Extensions.DependencyInjection;
using Shouldly;

namespace EasyFinance.Server.Tests.Controllers
{
    [Collection("Sequential")]
    public class RefundsControllerTests : BaseTests
    {
        private readonly Guid projectId;
        private readonly Guid categoryId;
        private readonly Guid expenseId;

        public RefundsControllerTests()
        {
            PrepareInMemoryDatabase();
            this.projectId = this.project1.Id;
            this.categoryId = this.project1.Categories.First().Id;

            using var scope = this.serviceProvider.CreateScope();
            var expenseService = scope.ServiceProvider.GetRequiredService<IExpenseService>();
            var response = expenseService.CreateAsync(
                this.user1,
                this.projectId,
                this.categoryId,
                new ExpenseRequestDTO
                {
                    Name = "Refundable expense",
                    Date = SystemClock.TodayDate,
                    Amount = 100m,
                    Budget = 0,
                    Items = []
                }).GetAwaiter().GetResult();
            response.Succeeded.ShouldBeTrue();
            this.expenseId = response.Data.Id;
        }

        [Fact]
        public async Task Create_ShouldReturnCreatedWithRefundResponse()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);

            var result = await controller.Create(this.projectId, this.categoryId, this.expenseId,
                new RefundRequestDTO { Name = "Partial refund", Date = SystemClock.TodayDate, Amount = 30m });

            var objectResult = result.ShouldBeOfType<CreatedAtActionResult>();
            objectResult.StatusCode.ShouldBe(StatusCodes.Status201Created);
            var refund = objectResult.Value.ShouldBeOfType<RefundResponseDTO>();
            refund.Id.ShouldNotBe(Guid.Empty);
            refund.Name.ShouldBe("Partial refund");
            refund.Date.ShouldBe(SystemClock.TodayDate);
            refund.Amount.ShouldBe(30m);
        }

        [Fact]
        public async Task Get_ShouldReturnOkWithRefundList()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);
            var created = await this.CreateRefundAsync(controller, 30m);

            var result = await controller.Get(this.projectId, this.categoryId, this.expenseId);

            var objectResult = result.ShouldBeOfType<ObjectResult>();
            objectResult.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var refunds = objectResult.Value.ShouldBeAssignableTo<ICollection<RefundResponseDTO>>();
            refunds.ShouldNotBeNull();
            refunds.ShouldContain(refund => refund.Id == created.Id && refund.Amount == 30m);
        }

        [Fact]
        public async Task Update_ShouldReturnOkWithUpdatedRefund()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);
            var created = await this.CreateRefundAsync(controller, 30m);
            var patch = new JsonPatchDocument<RefundRequestDTO>();
            patch.Replace(refund => refund.Name, "Updated refund");
            patch.Replace(refund => refund.Amount, 45m);

            var result = await controller.Update(this.projectId, this.categoryId, this.expenseId, created.Id, patch);

            var objectResult = result.ShouldBeOfType<ObjectResult>();
            objectResult.StatusCode.ShouldBe(StatusCodes.Status200OK);
            var refund = objectResult.Value.ShouldBeOfType<RefundResponseDTO>();
            refund.Name.ShouldBe("Updated refund");
            refund.Amount.ShouldBe(45m);
        }

        [Fact]
        public async Task DeleteThenRestore_ShouldHideAndRestoreRefund()
        {
            using var scope = this.serviceProvider.CreateScope();
            var controller = BuildController(scope.ServiceProvider);
            var created = await this.CreateRefundAsync(controller, 30m);

            var deleteResult = await controller.DeleteAsync(this.projectId, this.categoryId, this.expenseId, created.Id);
            ((IStatusCodeActionResult)deleteResult).StatusCode.ShouldBe(StatusCodes.Status200OK);

            var afterDelete = await controller.Get(this.projectId, this.categoryId, this.expenseId);
            var deletedList = afterDelete.ShouldBeOfType<ObjectResult>().Value.ShouldBeAssignableTo<ICollection<RefundResponseDTO>>();
            deletedList.ShouldBeEmpty();

            var restoreResult = await controller.RestoreAsync(this.projectId, this.categoryId, this.expenseId, created.Id);
            ((IStatusCodeActionResult)restoreResult).StatusCode.ShouldBe(StatusCodes.Status200OK);

            var afterRestore = await controller.Get(this.projectId, this.categoryId, this.expenseId);
            var restoredList = afterRestore.ShouldBeOfType<ObjectResult>().Value.ShouldBeAssignableTo<ICollection<RefundResponseDTO>>();
            restoredList.ShouldContain(refund => refund.Id == created.Id);
        }

        [Fact]
        public void ControllerRoutes_ShouldMatchTheRefundApiContract()
        {
            typeof(RefundsController).GetCustomAttribute<RouteAttribute>()!.Template
                .ShouldBe("api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/[controller]");

            var get = typeof(RefundsController).GetMethod(nameof(RefundsController.Get))!;
            var post = typeof(RefundsController).GetMethod(nameof(RefundsController.Create))!;
            var patch = typeof(RefundsController).GetMethod(nameof(RefundsController.Update))!;
            var delete = typeof(RefundsController).GetMethod(nameof(RefundsController.DeleteAsync))!;
            var restore = typeof(RefundsController).GetMethod(nameof(RefundsController.RestoreAsync))!;

            get.GetCustomAttribute<HttpGetAttribute>().ShouldNotBeNull();
            post.GetCustomAttribute<HttpPostAttribute>().ShouldNotBeNull();
            patch.GetCustomAttribute<HttpPatchAttribute>()!.Template.ShouldBe("{refundId}");
            delete.GetCustomAttribute<HttpDeleteAttribute>()!.Template.ShouldBe("{refundId}");
            restore.GetCustomAttribute<HttpPutAttribute>()!.Template.ShouldBe("{refundId}/restore");
        }

        private async Task<RefundResponseDTO> CreateRefundAsync(RefundsController controller, decimal amount)
        {
            var result = await controller.Create(this.projectId, this.categoryId, this.expenseId,
                new RefundRequestDTO { Name = "Refund", Date = SystemClock.TodayDate, Amount = amount });
            var objectResult = result.ShouldBeOfType<CreatedAtActionResult>();
            objectResult.StatusCode.ShouldBe(StatusCodes.Status201Created);
            return objectResult.Value.ShouldBeOfType<RefundResponseDTO>();
        }

        private RefundsController BuildController(IServiceProvider scopedServices)
        {
            var userManager = scopedServices.GetRequiredService<UserManager<User>>();
            return new RefundsController(scopedServices.GetRequiredService<IRefundService>(), userManager)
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
