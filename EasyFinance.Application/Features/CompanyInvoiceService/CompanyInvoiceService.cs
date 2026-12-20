using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Mappers;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;
using Microsoft.EntityFrameworkCore;

namespace EasyFinance.Application.Features.CompanyInvoiceService
{
    public class CompanyInvoiceService : ICompanyInvoiceService
    {
        private readonly IUnitOfWork unitOfWork;

        public CompanyInvoiceService(IUnitOfWork unitOfWork)
        {
            this.unitOfWork = unitOfWork;
        }

        public async Task<AppResponse<ICollection<CompanyInvoiceResponseDTO>>> GetAllAsync(Guid projectId)
        {
            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: false);
            if (projectResponse.Failed)
                return AppResponse<ICollection<CompanyInvoiceResponseDTO>>.Error(projectResponse.Messages);

            var invoices = projectResponse.Data.Incomes
                .Where(income => income.InvoiceDate.HasValue)
                .OrderByDescending(income => income.InvoiceDate)
                .ThenBy(income => income.Id)
                .ToCompanyInvoiceDTO()
                .ToList();

            return AppResponse<ICollection<CompanyInvoiceResponseDTO>>.Success(invoices);
        }

        public async Task<AppResponse<CompanyInvoiceResponseDTO>> GetByIdAsync(Guid projectId, Guid incomeId)
        {
            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: false);
            if (projectResponse.Failed)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(projectResponse.Messages);

            var invoice = GetInvoice(projectResponse.Data, incomeId);

            return AppResponse<CompanyInvoiceResponseDTO>.Success(invoice.ToCompanyInvoiceDTO());
        }

        public async Task<AppResponse<CompanyInvoiceResponseDTO>> CreateAsync(User user, Guid projectId, CompanyInvoiceRequestDTO invoiceDto)
        {
            if (invoiceDto == null)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(code: nameof(invoiceDto), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(invoiceDto)));

            if (user == null)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(code: nameof(user), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(user)));

            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: true);
            if (projectResponse.Failed)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(projectResponse.Messages);

            var project = projectResponse.Data;
            var createdBy = project.Incomes
                .Select(existing => existing.CreatedBy)
                .FirstOrDefault(existing => existing != null && existing.Id == user.Id)
                ?? user;
            var invoice = new Income(
                name: invoiceDto.Name,
                amount: invoiceDto.Amount,
                createdBy: createdBy,
                isPaid: false,
                clientName: invoiceDto.ClientName,
                invoiceDate: invoiceDto.InvoiceDate,
                dueDate: invoiceDto.DueDate);

            project.AddIncome(invoice);

            var savedIncome = unitOfWork.IncomeRepository.InsertOrUpdate(invoice);
            if (savedIncome.Failed)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(savedIncome.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse<CompanyInvoiceResponseDTO>.Success(invoice.ToCompanyInvoiceDTO());
        }

        public async Task<AppResponse<CompanyInvoiceResponseDTO>> UpdateAsync(Guid projectId, Guid incomeId, CompanyInvoiceRequestDTO invoiceDto)
        {
            if (invoiceDto == null)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(code: nameof(invoiceDto), description: string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(invoiceDto)));

            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: true);
            if (projectResponse.Failed)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(projectResponse.Messages);

            var invoice = GetInvoice(projectResponse.Data, incomeId);
            if (invoice.IsPaid)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(code: nameof(Income.IsPaid), description: ValidationMessages.PaidInvoiceCantBeEdited);

            var previousName = invoice.Name;
            var previousAmount = invoice.Amount;
            var previousClientName = invoice.ClientName;
            var previousInvoiceDate = invoice.InvoiceDate;
            var previousDueDate = invoice.DueDate;

            invoice.SetName(invoiceDto.Name);
            invoice.SetAmount(invoiceDto.Amount);
            invoice.SetClientName(invoiceDto.ClientName);
            invoice.SetInvoiceDate(invoiceDto.InvoiceDate);
            invoice.SetDueDate(invoiceDto.DueDate);

            var savedIncome = unitOfWork.IncomeRepository.InsertOrUpdate(invoice);
            if (savedIncome.Failed)
            {
                invoice.SetName(previousName);
                invoice.SetAmount(previousAmount);
                invoice.SetClientName(previousClientName);
                invoice.SetInvoiceDate(previousInvoiceDate);
                invoice.SetDueDate(previousDueDate);
                return AppResponse<CompanyInvoiceResponseDTO>.Error(savedIncome.Messages);
            }

            await unitOfWork.CommitAsync();

            return AppResponse<CompanyInvoiceResponseDTO>.Success(invoice.ToCompanyInvoiceDTO());
        }

        public async Task<AppResponse> DeleteAsync(Guid projectId, Guid incomeId)
        {
            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: true);
            if (projectResponse.Failed)
                return AppResponse.Error(projectResponse.Messages);

            var invoice = GetInvoice(projectResponse.Data, incomeId);
            if (invoice.IsPaid)
                return AppResponse.Error(code: nameof(Income.IsPaid), description: ValidationMessages.PaidInvoiceCantBeDeleted);

            invoice.SetDeleted();
            var savedIncome = unitOfWork.IncomeRepository.InsertOrUpdate(invoice);
            if (savedIncome.Failed)
                return AppResponse.Error(savedIncome.Messages);

            await unitOfWork.CommitAsync();

            return AppResponse.Success();
        }

        public async Task<AppResponse<CompanyInvoiceResponseDTO>> PayAsync(Guid projectId, Guid incomeId)
        {
            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: true);
            if (projectResponse.Failed)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(projectResponse.Messages);

            var invoice = GetInvoice(projectResponse.Data, incomeId);
            if (invoice.IsPaid)
                return AppResponse<CompanyInvoiceResponseDTO>.Success(invoice.ToCompanyInvoiceDTO());

            invoice.MarkAsPaid();
            var savedIncome = unitOfWork.IncomeRepository.InsertOrUpdate(invoice);
            if (savedIncome.Failed)
            {
                invoice.ReversePayment();
                return AppResponse<CompanyInvoiceResponseDTO>.Error(savedIncome.Messages);
            }

            await unitOfWork.CommitAsync();

            return AppResponse<CompanyInvoiceResponseDTO>.Success(invoice.ToCompanyInvoiceDTO());
        }

        public async Task<AppResponse<CompanyInvoiceResponseDTO>> ReverseAsync(Guid projectId, Guid incomeId)
        {
            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: true);
            if (projectResponse.Failed)
                return AppResponse<CompanyInvoiceResponseDTO>.Error(projectResponse.Messages);

            var invoice = GetInvoice(projectResponse.Data, incomeId);
            if (!invoice.IsPaid)
                return AppResponse<CompanyInvoiceResponseDTO>.Success(invoice.ToCompanyInvoiceDTO());

            var previousReceivedDate = invoice.Date;
            invoice.ReversePayment();
            var savedIncome = unitOfWork.IncomeRepository.InsertOrUpdate(invoice);
            if (savedIncome.Failed)
            {
                invoice.MarkAsPaid();
                invoice.SetDate(previousReceivedDate);
                return AppResponse<CompanyInvoiceResponseDTO>.Error(savedIncome.Messages);
            }

            await unitOfWork.CommitAsync();

            return AppResponse<CompanyInvoiceResponseDTO>.Success(invoice.ToCompanyInvoiceDTO());
        }

        public async Task<AppResponse<CompanyInvoiceSummaryResponseDTO>> GetSummaryAsync(Guid projectId)
        {
            var projectResponse = await GetCompanyProjectAsync(projectId, trackChanges: false);
            if (projectResponse.Failed)
                return AppResponse<CompanyInvoiceSummaryResponseDTO>.Error(projectResponse.Messages);

            var invoices = projectResponse.Data.Incomes
                .Where(income => income.InvoiceDate.HasValue)
                .ToList();
            var today = SystemClock.TodayDate;
            var unpaidInvoices = invoices.Where(income => !income.IsPaid).ToList();
            var overdueInvoices = unpaidInvoices
                .Where(income => income.DueDate.HasValue && income.DueDate.Value < today)
                .ToList();
            var paidInvoices = invoices.Where(income => income.IsPaid).ToList();

            var summary = new CompanyInvoiceSummaryResponseDTO
            {
                UnpaidCount = unpaidInvoices.Count,
                UnpaidAmount = unpaidInvoices.Sum(income => income.Amount),
                OverdueCount = overdueInvoices.Count,
                OverdueAmount = overdueInvoices.Sum(income => income.Amount),
                PaidCount = paidInvoices.Count,
                AveragePaymentDays = paidInvoices.Count == 0
                    ? null
                    : paidInvoices.Average(income => (decimal)(income.Date.DayNumber - income.InvoiceDate.GetValueOrDefault().DayNumber))
            };

            return AppResponse<CompanyInvoiceSummaryResponseDTO>.Success(summary);
        }

        private async Task<AppResponse<Project>> GetCompanyProjectAsync(Guid projectId, bool trackChanges)
        {
            // Writes validate the loaded income graph (InsertOrUpdate), so its creator must be
            // loaded with it. Reads only map persisted fields and must not join the User query
            // filter: an invoice created by a now-disabled user is still a persisted invoice.
            IQueryable<Project> projectQuery = trackChanges
                ? unitOfWork.ProjectRepository.Trackable()
                    // A former colleague may own a historical invoice. Their user row is
                    // filtered by the enabled-user query filter, but the persisted invoice
                    // must remain editable, payable and reversible by current managers.
                    .IgnoreQueryFilters()
                    .Where(project => !project.IsArchived)
                    .Include(p => p.Incomes.Where(income => !income.IsDeleted))
                        .ThenInclude(income => income.CreatedBy)
                : unitOfWork.ProjectRepository.NoTrackable()
                    .Include(p => p.Incomes);

            var project = await projectQuery
                .FirstOrDefaultAsync(p => p.Id == projectId)
                ?? throw new KeyNotFoundException(ValidationMessages.ProjectNotFound);

            if (!project.IsCompany)
                return AppResponse<Project>.Error(code: nameof(Project.IsCompany), description: ValidationMessages.ProjectIsNotCompany);

            return AppResponse<Project>.Success(project);
        }

        private static Income GetInvoice(Project project, Guid incomeId)
            => project.Incomes.FirstOrDefault(income =>
                    income.Id == incomeId
                    && income.InvoiceDate.HasValue
                    && !income.IsDeleted)
                ?? throw new KeyNotFoundException(ValidationMessages.IncomeNotFound);
    }
}
