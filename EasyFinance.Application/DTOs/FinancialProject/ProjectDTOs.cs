using System;
using System.Collections.Generic;
using EasyFinance.Domain.FinancialProject;

namespace EasyFinance.Application.DTOs.FinancialProject
{
    public class ProjectRequestDTO
    {
        public string Name { get; set; } = string.Empty;
        public string PreferredCurrency { get; set; } = string.Empty;
    }

    /// <summary>
    /// Body of PUT api/Projects/{projectId}/company. Company status is changed only through
    /// that dedicated route, never through the generic project request/patch.
    /// </summary>
    public class CompanyProjectRequestDTO
    {
        public bool IsCompany { get; set; }
    }

    public class ProjectResponseDTO
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string PreferredCurrency { get; set; } = string.Empty;
        public bool IsCompany { get; set; }
        public TaxYearType? TaxYearType { get; set; }
        public int? TaxYearStartMonth { get; set; }
        public int? TaxYearStartDay { get; set; }
        public TaxYearLabeling? TaxYearLabeling { get; set; }
    }

    public class ProjectOverviewSummaryResponseDTO
    {
        public decimal TotalIncome { get; set; }
        public decimal TotalExpense { get; set; }
        public ICollection<TransactionResponseDTO> LatestTransactions { get; set; } = [];
    }
}
