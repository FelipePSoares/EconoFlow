using System.Net;
using System.Security.Claims;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.RefundService;
using EasyFinance.Domain.AccessControl;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.AspNetCore.Mvc;

namespace EasyFinance.Server.Controllers
{
    [ApiController]
    [Route("api/Projects/{projectId}/Categories/{categoryId}/Expenses/{expenseId}/[controller]")]
    public class RefundsController : BaseController
    {
        private readonly IRefundService refundService;
        private readonly UserManager<User> userManager;

        public RefundsController(
            IRefundService refundService,
            UserManager<User> userManager)
        {
            this.refundService = refundService;
            this.userManager = userManager;
        }

        [HttpGet]
        public async Task<IActionResult> Get(Guid projectId, Guid categoryId, Guid expenseId)
        {
            var refunds = await refundService.GetAsync(projectId, categoryId, expenseId);
            return ValidateResponse(refunds, HttpStatusCode.OK);
        }

        [HttpPost]
        public async Task<IActionResult> Create(Guid projectId, Guid categoryId, Guid expenseId, [FromBody] RefundRequestDTO refundDto)
        {
            if (refundDto == null)
                return BadRequest();

            var id = HttpContext.User.Claims.First(claim => claim.Type == ClaimTypes.NameIdentifier);
            var user = await userManager.FindByIdAsync(id.Value);

            var refundResponse = await refundService.CreateAsync(
                user: user,
                projectId: projectId,
                categoryId: categoryId,
                expenseId: expenseId,
                refundDto: refundDto);

            return ValidateResponse(
                actionName: nameof(Get),
                routeValues: new { projectId, categoryId, expenseId },
                appResponse: refundResponse);
        }

        [HttpPatch("{refundId}")]
        public async Task<IActionResult> Update(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId, [FromBody] JsonPatchDocument<RefundRequestDTO> refundDto)
        {
            if (refundDto == null)
                return BadRequest();

            var result = await refundService.UpdateAsync(
                projectId: projectId,
                categoryId: categoryId,
                expenseId: expenseId,
                refundId: refundId,
                refundDto: refundDto);

            return ValidateResponse(result, HttpStatusCode.OK);
        }

        [HttpDelete("{refundId}")]
        public async Task<IActionResult> DeleteAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId)
        {
            var result = await refundService.DeleteAsync(projectId, categoryId, expenseId, refundId);
            return ValidateResponse(result, HttpStatusCode.OK);
        }

        [HttpPut("{refundId}/restore")]
        public async Task<IActionResult> RestoreAsync(Guid projectId, Guid categoryId, Guid expenseId, Guid refundId)
        {
            var result = await refundService.RestoreAsync(projectId, categoryId, expenseId, refundId);
            return ValidateResponse(result, HttpStatusCode.OK);
        }
    }
}
