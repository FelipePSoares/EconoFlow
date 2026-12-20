using System.Net;
using System.Security.Claims;
using EasyFinance.Application.DTOs.AccessControl;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Application.Features.AccessControlService;
using EasyFinance.Application.Features.CategoryService;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Application.Features.ProjectService;
using EasyFinance.Application.Mappers;
using EasyFinance.Domain.AccessControl;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.AspNetCore.Mvc;

namespace EasyFinance.Server.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ProjectsController : BaseController
    {
        private readonly IProjectService projectService;
        private readonly ICategoryService categoryService;
        private readonly IIncomeService incomeService;
        private readonly IAccessControlService accessControlService;
        private readonly UserManager<User> userManager;

        public ProjectsController(
            IProjectService projectService,
            ICategoryService categoryService,
            IIncomeService incomeService,
            IAccessControlService accessControlService,
            UserManager<User> userManager)
        {
            this.projectService = projectService;
            this.categoryService = categoryService;
            this.incomeService = incomeService;
            this.accessControlService = accessControlService;
            this.userManager = userManager;
        }

        [HttpGet]
        public IActionResult GetProjects()
        {
            var userId = new Guid(this.HttpContext.User.Claims.First(claim => claim.Type == ClaimTypes.NameIdentifier).Value);

            var projects = projectService.GetAll(userId);
            return ValidateResponse(projects, HttpStatusCode.OK);
        }

        [HttpGet("{projectId}")]
        public IActionResult GetProjectByIdAsync(Guid projectId)
        {
            var userId = new Guid(this.HttpContext.User.Claims.First(claim => claim.Type == ClaimTypes.NameIdentifier).Value);

            var project = projectService.GetById(userId, projectId);
            if (project == null) return NotFound();

            return ValidateResponse(project, HttpStatusCode.OK);
        }

        [HttpGet("{projectId}/year-summary/{year}")]
        public async Task<IActionResult> Get(Guid projectId, int year)
        {
            var incomes = await this.incomeService.GetAsync(projectId, year);
            var categories = await this.categoryService.GetAsync(projectId, year);
            var expenses = categories.Data.SelectMany(c => c.Expenses).ToList();

            // Extrapolation rule: the budget of the last month that has any budgeted expense is
            // taken as the budget of every later month of the year, because a budget the user
            // stopped re-typing is assumed to still be in force. The months before that one
            // count with the budgets they actually have. A project without a budgeted month has
            // nothing to extrapolate, so DefaultIfEmpty(0) makes the extrapolated part 0 and a
            // single multiplication covers both the empty and the populated case.
            var lastBudgetedMonth = expenses
                .Where(e => e.Budget != 0)
                .Select(e => e.Date.Month)
                .DefaultIfEmpty(0)
                .Max();
            var budgetInLastMonth = expenses
                .Where(e => e.Budget != 0 && e.Date.Month == lastBudgetedMonth)
                .Sum(e => e.Budget);
            var monthsToExtrapolate = 12 - lastBudgetedMonth;

            var totalBudget = expenses.Sum(e => e.Budget) + (budgetInLastMonth * monthsToExtrapolate);
            var totalOverspend = expenses.Sum(e => Math.Max(0, e.NetAmount - e.Budget));
            var totalSpend = expenses.Sum(e => e.NetAmount);

            // TotalSpend stays net of the overspend: the clients add TotalOverspend back to get
            // the gross spend (see annual-overview.component.ts), so returning the gross figure
            // here would count the overspend twice.
            return Ok(new
            {
                TotalBudget = totalBudget,
                TotalSpend = totalSpend - totalOverspend,
                TotalOverspend = totalOverspend,
                TotalRemaining = totalBudget - totalSpend,
                TotalEarned = incomes.Data.Sum(i => i.Amount),
            });
        }

        [HttpGet("{projectId}/overview/annual/{year}/expenses-by-category")]
        public async Task<IActionResult> GetAnnualExpensesByCategory(Guid projectId, int year)
        {
            var categories = await this.categoryService.GetAsync(projectId, year);

            var response = categories.Data
                .Select(category => new
                {
                    Name = category.Name,
                    Amount = category.Expenses?.Sum(expense => expense.NetAmount) ?? 0
                })
                .Where(item => item.Amount > 0)
                .OrderByDescending(item => item.Amount)
                .ToList();

            return Ok(response);
        }

        [HttpGet("{projectId}/overview/summary")]
        public async Task<IActionResult> GetOverviewSummary(Guid projectId, [FromQuery] DateOnly from, [FromQuery] DateOnly to, [FromQuery] int numberOfTransactions = 10)
        {
            var response = await this.projectService.GetOverviewSummaryAsync(projectId, from, to, numberOfTransactions);
            return ValidateResponse(response, HttpStatusCode.OK);
        }

        [HttpPost]
        public async Task<IActionResult> CreateProject([FromBody] ProjectRequestDTO projectDto)
        {
            if (projectDto == null) return BadRequest();

            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var existentUserProjects = this.projectService.GetAll(user.Id);

            if (existentUserProjects.Data.Count > 0)
            {
                var projectExistent = existentUserProjects.Data.FirstOrDefault(p => p.Project.Name == projectDto.Name);

                if (projectExistent != default)
                    return ValidateResponse(AppResponse<UserProjectResponseDTO>.Success(projectExistent), HttpStatusCode.OK);
            }

            var createdProject = await projectService.CreateAsync(user, projectDto.FromDTO(), existentUserProjects.Data.Count == 0);

            return ValidateResponse(actionName: nameof(GetProjectByIdAsync), routeValues: new { projectId = createdProject.Data?.Project?.Id }, appResponse: createdProject);
        }

        [HttpPatch("{projectId}")]
        public async Task<IActionResult> UpdateProject(Guid projectId, [FromBody] JsonPatchDocument<ProjectRequestDTO> projectDto)
        {
            if (projectDto == null) return BadRequest();

            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var updateResult = await projectService.UpdateAsync(user, projectId, projectDto);

            return ValidateResponse(updateResult, HttpStatusCode.OK);
        }

        [HttpPut("{projectId}/company")]
        public async Task<IActionResult> SetCompanyAsync(Guid projectId, [FromBody] CompanyProjectRequestDTO companyDto)
        {
            if (companyDto == null) return BadRequest();

            var response = await projectService.SetCompanyAsync(projectId, companyDto);

            return ValidateResponse(response, HttpStatusCode.OK);
        }

        [HttpPut("{projectId}/archive")]
        public async Task<IActionResult> ArchiveProjectAsync(Guid projectId)
        {
            var deleteResult = await projectService.ArchiveAsync(projectId);

            return ValidateResponse(deleteResult, HttpStatusCode.NoContent);
        }

        [HttpPost("{projectId}/copy-budget-previous-month/{currentDate}")]
        public async Task<IActionResult> CopyFrom(Guid projectId, DateOnly currentDate)
        {
            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var newExpenses = await projectService.CopyBudgetFromPreviousMonthAsync(user, projectId, currentDate);

            return ValidateResponse(newExpenses, HttpStatusCode.OK);
        }

        [HttpGet("{projectId}/latests/{numberOfTransactions}")]
        public async Task<IActionResult> GetLatestTransactions(Guid projectId, int numberOfTransactions)
        {
            var response = await projectService.GetLatestAsync(projectId, numberOfTransactions);

            return ValidateResponse(response, HttpStatusCode.OK);
        }

        [HttpPatch("{projectId}/access")]
        public async Task<IActionResult> UpdateAccessAsync(Guid projectId, [FromBody] JsonPatchDocument<IList<UserProjectRequestDTO>> userProjectDto)
        {
            if (userProjectDto == null) return BadRequest();

            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var hasAuthorization = accessControlService.HasAuthorization(user.Id, projectId, Role.Admin);

            if (!hasAuthorization)
                throw new UnauthorizedAccessException();

            var updateResult = await accessControlService.UpdateAccessAsync(user, projectId, userProjectDto);

            if (updateResult.Succeeded)
                updateResult = AppResponse<IEnumerable<UserProjectResponseDTO>>.Success(updateResult.Data.Where(data => data.UserId != user.Id));

            return ValidateResponse(updateResult, HttpStatusCode.OK);
        }

        [HttpPost("{token}/accept")]
        public async Task<IActionResult> AcceptInvitationAsync(Guid token)
        {
            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var response = await accessControlService.AcceptInvitationAsync(user, token);

            return ValidateResponse(response, HttpStatusCode.OK);
        }

        [HttpGet("{projectId}/users")]
        public async Task<IActionResult> GetProjectUsersAsync(Guid projectId)
        {
            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var response = await accessControlService.GetUsers(user, projectId);

            return ValidateResponse(response, HttpStatusCode.OK);
        }

        [HttpDelete("{projectId}/access/{userProjectId}")]
        public async Task<IActionResult> DeleteUserProjectAsync(Guid projectId, Guid userProjectId)
        {
            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var hasAuthorization = accessControlService.HasAuthorization(user.Id, projectId, Role.Admin);

            if (!hasAuthorization)
                throw new UnauthorizedAccessException();

            AppResponse result = await this.accessControlService.RemoveAccessAsync(projectId, userProjectId);

            return ValidateResponse(result, HttpStatusCode.OK);
        }

        [HttpPost("{projectId}/smart-setup")]
        public async Task<IActionResult> SmartSetupAsync(Guid projectId, SmartSetupRequestDTO smartRequest)
        {
            var user = await this.userManager.GetUserAsync(this.HttpContext.User);

            var hasAuthorization = accessControlService.HasAuthorization(user.Id, projectId, Role.Manager);

            if (!hasAuthorization)
                throw new UnauthorizedAccessException();

            AppResponse result = await this.projectService.SmartSetupAsync(user, projectId, smartRequest);

            return ValidateResponse(result, HttpStatusCode.OK);
        }
    }
}
