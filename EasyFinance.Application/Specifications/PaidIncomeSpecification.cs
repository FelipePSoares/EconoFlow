using System;
using System.Linq;
using System.Linq.Expressions;
using EasyFinance.Domain.Financial;

namespace EasyFinance.Application.Specifications
{
    /// <summary>
    /// The single paid-income condition used by every earned-income read and aggregate path.
    /// An unpaid company invoice has Date = default(DateOnly) (the year-1 sentinel), so it can
    /// never be kept out of a list, year summary or total by a received-date filter alone.
    /// </summary>
    public static class PaidIncomeSpecification
    {
        public static readonly Expression<Func<Income, bool>> IsPaid = income => income.IsPaid;

        public static IQueryable<Income> PaidOnly(this IQueryable<Income> incomes)
            => incomes.Where(IsPaid);
    }
}
