using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.AccessControl;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.DTOs.FinancialProject;
using EasyFinance.Application.Mappers;
using EasyFinance.Application.Specifications;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.JsonPatch;
using Microsoft.EntityFrameworkCore;

namespace EasyFinance.Application.Features.ProjectService
{
    public class ProjectService : IProjectService
    {
        private readonly IUnitOfWork unitOfWork;
        private readonly UserManager<User> userManager;

        public ProjectService(IUnitOfWork unitOfWork, UserManager<User> userManager)
        {
            this.unitOfWork = unitOfWork;
            this.userManager = userManager;
        }

        public AppResponse<ICollection<UserProjectResponseDTO>> GetAll(Guid userId)
        {
            var result = unitOfWork.UserProjectRepository.NoTrackable().Include(up => up.Project).Include(up => up.User)
                .Where(up => up.User.Id == userId)
                .ToDTO()
                .ToList();

            return AppResponse<ICollection<UserProjectResponseDTO>>.Success(result);
        }

        public AppResponse<UserProjectResponseDTO> GetById(Guid userId, Guid projectId)
        {
            var result = unitOfWork.UserProjectRepository.NoTrackable()
                .Include(up => up.Project)
                .Include(up => up.User)
                .ToDTO()
                .FirstOrDefault(up => up.Project.Id == projectId && up.UserId == userId);

            return AppResponse<UserProjectResponseDTO>.Success(result);
        }

        public async Task<AppResponse<UserProjectResponseDTO>> CreateAsync(User user, Project project, bool isFirstProject)
        {
            if (project == default)
                return AppResponse<UserProjectResponseDTO>.Error(code: nameof(project), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(project)));

            if (user == default)
                return AppResponse<UserProjectResponseDTO>.Error(code: nameof(user), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(user)));

            var savedProject = unitOfWork.ProjectRepository.InsertOrUpdate(project);
            if (savedProject.Failed)
                return AppResponse<UserProjectResponseDTO>.Error(savedProject.Messages);

            var userProject = new UserProject(user, project, Role.Admin);
            userProject.SetAccepted();

            var savedUserProject = unitOfWork.UserProjectRepository.InsertOrUpdate(userProject);
            if (savedUserProject.Failed)
                return AppResponse<UserProjectResponseDTO>.Error(savedUserProject.Messages);

            await unitOfWork.CommitAsync();

            if (isFirstProject)
            {
                user.SetDefaultProject(project.Id);
                await userManager.UpdateAsync(user);
            }

            return AppResponse<UserProjectResponseDTO>.Success(savedUserProject.Data.ToDTO());
        }

        public async Task<AppResponse<ProjectResponseDTO>> UpdateAsync(User user, Guid projectId, JsonPatchDocument<ProjectRequestDTO> projectDto)
        {
            var existingProject = unitOfWork.ProjectRepository
                .Trackable()
                .FirstOrDefault(up => up.Id == projectId) ?? throw new KeyNotFoundException(ValidationMessages.ProjectNotFound);

            var dto = existingProject.ToRequestDTO();

            projectDto.ApplyTo(dto);

            var result = dto.FromDTO(existingProject);

            return await UpdateAsync(result);
        }

        public async Task<AppResponse<ProjectResponseDTO>> SetCompanyAsync(Guid projectId, CompanyProjectRequestDTO projectDto)
        {
            if (projectDto == null)
                return AppResponse<ProjectResponseDTO>.Error(code: nameof(projectDto), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(projectDto)));

            var project = await unitOfWork.ProjectRepository
                .Trackable()
                .Include(p => p.Incomes)
                    .ThenInclude(income => income.CreatedBy)
                .FirstOrDefaultAsync(p => p.Id == projectId) ?? throw new KeyNotFoundException(ValidationMessages.ProjectNotFound);

            if (!projectDto.IsCompany)
            {
                // Check unpaid invoices through their own query as well: the tracked project
                // graph above includes CreatedBy (needed for validation), and the User query
                // filter must not be able to hide an unpaid invoice from this guard.
                var hasUnpaidInvoices = await unitOfWork.ProjectRepository
                    .NoTrackable()
                    .Where(p => p.Id == projectId)
                    .SelectMany(p => p.Incomes)
                    .AnyAsync(income => !income.IsPaid);

                if (hasUnpaidInvoices || project.Incomes.Any(income => !income.IsPaid && !income.IsDeleted))
                    return AppResponse<ProjectResponseDTO>.Error(code: nameof(Project.Incomes), description: ValidationMessages.PersonalProjectCantHaveUnpaidIncomes);
            }

            var wasCompany = project.IsCompany;
            project.SetIsCompany(projectDto.IsCompany);

            var savedProject = unitOfWork.ProjectRepository.InsertOrUpdate(project);
            if (savedProject.Failed)
            {
                project.SetIsCompany(wasCompany);
                return AppResponse<ProjectResponseDTO>.Error(savedProject.Messages);
            }

            await unitOfWork.CommitAsync();

            return AppResponse<ProjectResponseDTO>.Success(project.ToDTO());
        }

        public async Task<AppResponse> ArchiveAsync(Guid id)
        {
            if (id == Guid.Empty)
                return AppResponse.Error(code: nameof(id), description: ValidationMessages.InvalidProjectId);

            var project = unitOfWork.ProjectRepository
                .Trackable()
                .FirstOrDefault(product => product.Id == id) ?? throw new KeyNotFoundException(ValidationMessages.ProjectNotFound);

            project.SetArchive();

            var savedProject = unitOfWork.ProjectRepository.InsertOrUpdate(project);
            if (savedProject.Failed)
                return AppResponse<ProjectResponseDTO>.Error(savedProject.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse<ICollection<ExpenseResponseDTO>>> CopyBudgetFromPreviousMonthAsync(User user, Guid id, DateOnly currentDate)
        {
            if (id == Guid.Empty)
                return AppResponse<ICollection<ExpenseResponseDTO>>.Error(code: nameof(id), description: ValidationMessages.InvalidProjectId);

            if (currentDate == DateOnly.MinValue)
                return AppResponse<ICollection<ExpenseResponseDTO>>.Error(code: nameof(currentDate), description: ValidationMessages.InvalidDate);

            var project = await unitOfWork.ProjectRepository.Trackable()
                .Include(p => p.Categories)
                    .ThenInclude(c => c.Expenses)
                .FirstOrDefaultAsync(up => up.Id == id);

            if (project.Categories.Any(c => c.Expenses.Any(e => e.Date.Month == currentDate.Month && e.Date.Year == currentDate.Year && e.Budget > 0)))
                return AppResponse<ICollection<ExpenseResponseDTO>>.Error(description: ValidationMessages.CantImportBudgetBecauseAlreadyExists);

            var newExpenses = project.Categories.SelectMany(c => c.CopyBudgetToCurrentMonth(user, currentDate)).ToDTO().ToList();

            await unitOfWork.CommitAsync();

            return AppResponse<ICollection<ExpenseResponseDTO>>.Success(newExpenses);
        }

        public async Task<AppResponse> DeleteOrRemoveLinkAsync(User user)
        {
            var userProjects = await unitOfWork.UserProjectRepository.Trackable()
                .Include(up => up.Project)
                    .ThenInclude(up => up.Categories)
                        .ThenInclude(up => up.Expenses)
                            .ThenInclude(up => up.Items)
                .Where(up => up.User.Id == user.Id).ToListAsync();

            var projectsToUnlink = await unitOfWork.UserProjectRepository.NoTrackable().Include(up => up.Project)
                .Where(up =>
                    userProjects.Select(x => x.Project.Id).Contains(up.Project.Id) &&
                    up.Role == Role.Admin &&
                    up.User.Id != user.Id
                )
                .Select(up => up.Project.Id)
                .Distinct()
                .ToListAsync();

            foreach (var userProject in userProjects)
            {
                if (projectsToUnlink.Contains(userProject.Project.Id))
                    unitOfWork.UserProjectRepository.Delete(userProject);
                else
                {
                    var items = userProject.Project.Categories.SelectMany(c => c.Expenses.SelectMany(e => e.Items));
                    foreach (var item in items)
                    {
                        unitOfWork.ExpenseItemRepository.Delete(item);
                    }

                    var expenses = userProject.Project.Categories.SelectMany(c => c.Expenses);
                    foreach (var expense in expenses)
                    {
                        unitOfWork.ExpenseRepository.Delete(expense);
                    }

                    var ups = unitOfWork.UserProjectRepository.Trackable().Where(up => up.Project.Id == userProject.Project.Id).ToList();

                    foreach (var up in userProjects)
                    {
                        unitOfWork.UserProjectRepository.Delete(up);
                    }

                    unitOfWork.ProjectRepository.Delete(userProject.Project);
                }
            }

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse<IList<string>>> GetProjectsWhereUserIsSoleAdminAsync(User user)
        {
            var userProjects = await unitOfWork.UserProjectRepository.Trackable().Include(up => up.Project)
                .Where(up => up.User.Id == user.Id && up.Role == Role.Admin)
                .ToListAsync();

            var projectsWithOthersAdmins = await unitOfWork.UserProjectRepository.NoTrackable().Include(up => up.Project)
                .Where(up =>
                    userProjects.Select(x => x.Project.Id).Contains(up.Project.Id) &&
                    up.Role == Role.Admin &&
                    up.User.Id != user.Id
                )
                .Select(up => up.Project.Id)
                .Distinct()
                .ToListAsync();

            var result = userProjects.Where(up => !projectsWithOthersAdmins.Contains(up.Project.Id)).Select(up => up.Project.Name).ToList();
            return AppResponse<IList<string>>.Success(result);
        }

        public async Task<AppResponse<ICollection<TransactionResponseDTO>>> GetLatestAsync(Guid projectId, int numberOfTransactions)
        {
            var result = await this.GetLatestTransactionsInternalAsync(projectId, numberOfTransactions);
            return AppResponse<ICollection<TransactionResponseDTO>>.Success(result);
        }

        public async Task<AppResponse<ProjectOverviewSummaryResponseDTO>> GetOverviewSummaryAsync(Guid projectId, DateOnly from, DateOnly to, int numberOfTransactions)
        {
            if (projectId == Guid.Empty)
                return AppResponse<ProjectOverviewSummaryResponseDTO>.Error(nameof(projectId), ValidationMessages.InvalidProjectId);

            if (from >= to)
                return AppResponse<ProjectOverviewSummaryResponseDTO>.Error(nameof(from), ValidationMessages.InvalidDate);

            if (numberOfTransactions <= 0)
                return AppResponse<ProjectOverviewSummaryResponseDTO>.Error(nameof(numberOfTransactions), ValidationMessages.InvalidData);

            var projectExists = await this.unitOfWork.ProjectRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .AnyAsync(project => project.Id == projectId);

            if (!projectExists)
                throw new KeyNotFoundException(ValidationMessages.ProjectNotFound);

            var totalIncome = await this.unitOfWork.ProjectRepository
                .NoTrackable()
                .Where(project => project.Id == projectId)
                .SelectMany(project => project.Incomes)
                .PaidOnly()
                .Where(income => income.Date >= from && income.Date < to)
                .SumAsync(income => (decimal?)income.Amount);

            var expenses = await this.unitOfWork.ProjectRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Where(project => project.Id == projectId)
                .SelectMany(project => project.Categories.SelectMany(category => category.Expenses
                    .Where(expense => expense.Date >= from && expense.Date < to && !expense.IsDeleted)))
                .Include(expense => expense.Items.Where(item => !item.IsDeleted))
                .Include(expense => expense.Refunds.Where(refund => !refund.IsDeleted))
                .ToListAsync();

            var latestTransactions = await this.GetLatestTransactionsInternalAsync(projectId, numberOfTransactions, from, to);

            var response = new ProjectOverviewSummaryResponseDTO
            {
                TotalIncome = totalIncome ?? 0m,
                TotalExpense = expenses.Sum(expense => expense.NetAmount),
                LatestTransactions = latestTransactions
            };

            return AppResponse<ProjectOverviewSummaryResponseDTO>.Success(response);
        }

        private async Task<ICollection<TransactionResponseDTO>> GetLatestTransactionsInternalAsync(Guid projectId, int numberOfTransactions, DateOnly? from = null, DateOnly? to = null)
        {
            var incomes = await this.unitOfWork.ProjectRepository
                .NoTrackable()
                .Where(project => project.Id == projectId)
                .SelectMany(project => project.Incomes)
                .PaidOnly()
                .Where(income => income.Amount > 0
                    && (!from.HasValue || income.Date >= from.Value)
                    && (!to.HasValue || income.Date < to.Value))
                .OrderByDescending(income => income.Date)
                .Take(numberOfTransactions)
                .Select(income => new TransactionResponseDTO
                {
                    Id = income.Id,
                    Name = income.Name,
                    Date = income.Date,
                    Amount = income.Amount,
                    Type = TransactionType.Income,
                    CategoryName = null,
                    ParentExpenseName = null
                })
                .ToListAsync();

            var categories = await this.unitOfWork.ProjectRepository
                .NoTrackable()
                .IgnoreQueryFilters()
                .Where(project => project.Id == projectId)
                .SelectMany(project => project.Categories)
                .Include(category => category.Expenses.Where(expense => !expense.IsDeleted))
                    .ThenInclude(expense => expense.Items.Where(item => !item.IsDeleted))
                .Include(category => category.Expenses.Where(expense => !expense.IsDeleted))
                    .ThenInclude(expense => expense.Refunds)
                .ToListAsync();

            bool InRange(DateOnly date) => (!from.HasValue || date >= from.Value) && (!to.HasValue || date < to.Value);

            var expenses = new List<TransactionResponseDTO>();
            foreach (var category in categories)
            {
                foreach (var expense in category.Expenses)
                {
                    if (expense.Items.Count == 0)
                    {
                        if (!InRange(expense.Date) || expense.NetAmount <= 0)
                            continue;

                        expenses.Add(new TransactionResponseDTO
                        {
                            Id = expense.Id,
                            Name = expense.Name,
                            Date = expense.Date,
                            Amount = expense.NetAmount,
                            Type = TransactionType.Expense,
                            CategoryName = category.Name,
                            ParentExpenseName = null
                        });
                    }
                    else if (expense.Refunds.Any(r => !r.IsDeleted))
                    {
                        if (!InRange(expense.Date) || expense.NetAmount <= 0)
                            continue;

                        expenses.Add(new TransactionResponseDTO
                        {
                            Id = expense.Id,
                            Name = expense.Name,
                            Date = expense.Date,
                            Amount = expense.NetAmount,
                            Type = TransactionType.Expense,
                            CategoryName = category.Name,
                            ParentExpenseName = null
                        });
                    }
                    else
                    {
                        foreach (var item in expense.Items.Where(item => item.Amount > 0 && InRange(item.Date)))
                        {
                            expenses.Add(new TransactionResponseDTO
                            {
                                Id = item.Id,
                                Name = item.Name,
                                Date = item.Date,
                                Amount = item.Amount,
                                Type = TransactionType.Expense,
                                CategoryName = category.Name,
                                ParentExpenseName = expense.Name
                            });
                        }
                    }
                }
            }

            var result = incomes
                .Concat(expenses)
                .OrderByDescending(transaction => transaction.Date)
                .Take(numberOfTransactions)
                .ToList();

            return result;
        }

        public async Task<AppResponse> SmartSetupAsync(User user, Guid projectId, SmartSetupRequestDTO smartRequest)
        {
            var project = await unitOfWork.ProjectRepository
                .NoTrackable()
                .Include(p => p.Incomes)
                .Include(p => p.Categories)
                .FirstOrDefaultAsync(p => p.Id == projectId);

            if (project.Categories.Count > 0)
                return AppResponse.Error(ValidationMessages.SmartSetupNotAvailable);

            var categories = smartRequest.DefaultCategories
                .Select(c => Category.CreateDefaultCategoryWithExpense(user, c.Name, c.Percentage, smartRequest.AnnualIncome, smartRequest.Date))
                .ToList();

            var result = AppResponse.Success();

            foreach (var category in categories)
            {
                foreach (var expense in category.Expenses)
                {
                    var savedExpense = this.unitOfWork.ExpenseRepository.InsertOrUpdate(expense);
                    if (savedExpense.Failed)
                        result.AddErrorMessage(savedExpense.Messages);
                }

                var savedCategory = this.unitOfWork.CategoryRepository.InsertOrUpdate(category);
                if (savedCategory.Failed)
                    result.AddErrorMessage(savedCategory.Messages);

                project.Categories.Add(savedCategory.Data);
            }

            var fixedExpensesCategory = categories.FirstOrDefault(c => c.Name == Category.FixedExpenses.Name);
            var fixedExpensesBudget = fixedExpensesCategory?.TotalBudget ?? 0;
            var defaultTarget = fixedExpensesBudget * 6;

            var emergencyTarget = smartRequest.EmergencyReserveTarget > 0
                ? smartRequest.EmergencyReserveTarget.Value
                : defaultTarget;

            var plan = new Plan(
                projectId: projectId,
                type: PlanType.EmergencyReserve,
                name: ValidationMessages.EmergencyFund,
                targetAmount: emergencyTarget,
                currentBalance: 0m
            );

            var savedPlan = this.unitOfWork.PlanRepository.InsertOrUpdate(plan);
            if (savedPlan.Failed)
                result.AddErrorMessage(savedPlan.Messages);

            var savedProject = this.unitOfWork.ProjectRepository.InsertOrUpdate(project);
            if (savedProject.Failed)
                result.AddErrorMessage(savedProject.Messages);

            if (result.Failed)
                return result;

            await unitOfWork.CommitAsync();

            return result;
        }

        private async Task<AppResponse<ProjectResponseDTO>> UpdateAsync(Project project)
        {
            if (project == default)
                return AppResponse<ProjectResponseDTO>.Error(code: nameof(project), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(project)));

            var savedProject = unitOfWork.ProjectRepository.InsertOrUpdate(project);
            if (savedProject.Failed)
                return AppResponse<ProjectResponseDTO>.Error(savedProject.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse<ProjectResponseDTO>.Success(project.ToDTO());
        }
    }
}
