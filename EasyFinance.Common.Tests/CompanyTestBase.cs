using System;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using FpsSoftware.Chassis;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Common.Tests
{
    /// <summary>
    /// Test helpers shared by the company-project service and controller tests. Invoices are
    /// seeded through the domain constructor (the foundation contract) so the paid-only tests
    /// do not depend on the workflow service they are about to pin.
    /// </summary>
    public abstract class CompanyTestBase : BaseTests
    {
        protected async Task MarkProjectAsCompanyAsync(Guid projectId, bool isCompany = true)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var project = await unitOfWork.ProjectRepository
                .Trackable()
                .Include(p => p.Incomes)
                    .ThenInclude(income => income.CreatedBy)
                .FirstAsync(p => p.Id == projectId);

            project.SetIsCompany(isCompany);
            var savedProject = unitOfWork.ProjectRepository.InsertOrUpdate(project);
            if (savedProject.Failed)
                throw new InvalidOperationException(Format(savedProject));

            await unitOfWork.CommitAsync();
        }

        protected async Task<Income> SeedInvoiceAsync(
            Guid projectId,
            string name,
            decimal amount,
            DateOnly invoiceDate,
            DateOnly? dueDate = null,
            string? clientName = null,
            bool isPaid = false,
            DateOnly? receivedDate = null,
            Guid? id = null,
            bool makeCompany = true,
            User? createdBy = null)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var project = await unitOfWork.ProjectRepository
                .Trackable()
                .Include(p => p.Incomes)
                    .ThenInclude(income => income.CreatedBy)
                .FirstAsync(p => p.Id == projectId);

            if (makeCompany)
                project.SetIsCompany(true);

            var requestedCreator = createdBy ?? this.user1;
            var creator = project.Incomes
                .Select(existing => existing.CreatedBy)
                .FirstOrDefault(existing => existing != null && existing.Id == requestedCreator.Id)
                ?? requestedCreator;
            var received = isPaid ? receivedDate ?? SystemClock.TodayDate : default;
            var invoice = new Income(
                name: name,
                date: received,
                amount: amount,
                createdBy: creator,
                isPaid: isPaid,
                clientName: clientName,
                invoiceDate: invoiceDate,
                dueDate: dueDate);

            if (id.HasValue)
                invoice.SetId(id.Value);

            var savedIncome = unitOfWork.IncomeRepository.InsertOrUpdate(invoice);
            if (savedIncome.Failed)
                throw new InvalidOperationException(Format(savedIncome));

            project.AddIncome(invoice);

            var savedProject = unitOfWork.ProjectRepository.InsertOrUpdate(project);
            if (savedProject.Failed)
                throw new InvalidOperationException(Format(savedProject));

            await unitOfWork.CommitAsync();

            return invoice;
        }

        protected async Task SoftDeleteInvoiceAsync(Guid incomeId)
        {
            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var income = await unitOfWork.IncomeRepository
                .Trackable()
                .Include(i => i.CreatedBy)
                .FirstAsync(i => i.Id == incomeId);

            income.SetDeleted();
            var savedIncome = unitOfWork.IncomeRepository.InsertOrUpdate(income);
            if (savedIncome.Failed)
                throw new InvalidOperationException(Format(savedIncome));

            await unitOfWork.CommitAsync();
        }

        protected static string Format(AppResponse response)
            => string.Join("; ", response.Messages.Select(message => $"{message.Code}: {message.Description}"));
    }
}
