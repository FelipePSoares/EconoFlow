using System.Net;
using System.Security.Claims;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.CompanyInvoiceService;
using EasyFinance.Domain.AccessControl;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace EasyFinance.Server.Controllers
{
    [ApiController]
    [Route("api/Projects/{projectId}/CompanyInvoices")]
    public class CompanyInvoicesController : BaseController
    {
        private readonly ICompanyInvoiceService companyInvoiceService;
        private readonly UserManager<User> userManager;

        public CompanyInvoicesController(
            ICompanyInvoiceService companyInvoiceService,
            UserManager<User> userManager)
        {
            this.companyInvoiceService = companyInvoiceService;
            this.userManager = userManager;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll(Guid projectId)
        {
            var invoices = await companyInvoiceService.GetAllAsync(projectId);
            return ValidateResponse(invoices, HttpStatusCode.OK);
        }

        [HttpGet("summary")]
        public async Task<IActionResult> GetSummary(Guid projectId)
        {
            var summary = await companyInvoiceService.GetSummaryAsync(projectId);
            return ValidateResponse(summary, HttpStatusCode.OK);
        }

        [HttpGet("{incomeId:guid}")]
        public async Task<IActionResult> GetById(Guid projectId, Guid incomeId)
        {
            var invoice = await companyInvoiceService.GetByIdAsync(projectId, incomeId);
            return ValidateResponse(invoice, HttpStatusCode.OK);
        }

        [HttpPost]
        public async Task<IActionResult> Create(Guid projectId, [FromBody] CompanyInvoiceRequestDTO invoiceDto)
        {
            if (invoiceDto == null) return BadRequest();

            var userIdClaim = HttpContext.User.Claims.First(claim => claim.Type == ClaimTypes.NameIdentifier);
            var user = await userManager.FindByIdAsync(userIdClaim.Value);
            var createdInvoice = await companyInvoiceService.CreateAsync(user, projectId, invoiceDto);

            return ValidateResponse(
                actionName: nameof(GetById),
                routeValues: new { projectId, incomeId = createdInvoice?.Data?.Id },
                appResponse: createdInvoice);
        }

        [HttpPut("{incomeId:guid}")]
        public async Task<IActionResult> Update(Guid projectId, Guid incomeId, [FromBody] CompanyInvoiceRequestDTO invoiceDto)
        {
            if (invoiceDto == null) return BadRequest();

            var updatedInvoice = await companyInvoiceService.UpdateAsync(projectId, incomeId, invoiceDto);
            return ValidateResponse(updatedInvoice, HttpStatusCode.OK);
        }

        [HttpDelete("{incomeId:guid}")]
        public async Task<IActionResult> DeleteAsync(Guid projectId, Guid incomeId)
        {
            var result = await companyInvoiceService.DeleteAsync(projectId, incomeId);
            return ValidateResponse(result, HttpStatusCode.NoContent);
        }

        [HttpPost("{incomeId:guid}/pay")]
        public async Task<IActionResult> Pay(Guid projectId, Guid incomeId)
        {
            var result = await companyInvoiceService.PayAsync(projectId, incomeId);
            return ValidateResponse(result, HttpStatusCode.OK);
        }

        [HttpPost("{incomeId:guid}/reverse")]
        public async Task<IActionResult> Reverse(Guid projectId, Guid incomeId)
        {
            var result = await companyInvoiceService.ReverseAsync(projectId, incomeId);
            return ValidateResponse(result, HttpStatusCode.OK);
        }
    }
}
