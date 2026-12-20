using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Domain.Financial;

namespace EasyFinance.Application.Mappers
{
    public static class IncomeMap
    {
        public static IEnumerable<IncomeResponseDTO> ToDTO(this ICollection<Income> incomes) => incomes.Select(p => p.ToDTO());
        public static IEnumerable<IncomeResponseDTO> ToDTO(this IEnumerable<Income> incomes) => incomes.Select(p => p.ToDTO());

        public static IncomeResponseDTO ToDTO(this Income income)
        {
            ArgumentNullException.ThrowIfNull(income);

            EnsurePaidIncome(income, nameof(ToDTO));

            return new IncomeResponseDTO()
            {
                Id = income.Id,
                Name = income.Name,
                Amount = income.Amount,
                Date = income.Date,
                IsPaid = income.IsPaid,
                ClientName = income.ClientName,
                InvoiceDate = income.InvoiceDate,
                DueDate = income.DueDate,
                Attachments = income.Attachments.ToAttachmentDTO()
            };
        }

        public static IncomeRequestDTO ToRequestDTO(this Income income)
        {
            ArgumentNullException.ThrowIfNull(income);

            EnsurePaidIncome(income, nameof(ToRequestDTO));

            return new IncomeRequestDTO()
            {
                Name = income.Name,
                Amount = income.Amount,
                Date = income.Date,
                TemporaryAttachmentIds = []
            };
        }

        public static IEnumerable<Income> FromDTO(this ICollection<IncomeRequestDTO> incomes) => incomes.Select(p => p.FromDTO());

        public static Income FromDTO(this IncomeRequestDTO incomeDTO, Income income = null)
        {
            ArgumentNullException.ThrowIfNull(incomeDTO);

            if (income != null)
            {
                EnsurePaidIncome(income, nameof(FromDTO));
                income.SetName(incomeDTO.Name);
                income.SetAmount(incomeDTO.Amount);
                income.SetDate(incomeDTO.Date);
            }

            return new Income(name: incomeDTO.Name, amount: incomeDTO.Amount, date: incomeDTO.Date);
        }

        // IncomeResponseDTO/IncomeRequestDTO are the paid-income contract: their Date is the
        // received date. An unpaid invoice has no received date and is only represented by
        // the dedicated company invoice DTOs, so mapping one as paid income is a programming
        // error rather than a business failure (services must filter IsPaid and return an
        // AppResponse for a request that targets an unpaid invoice).
        private static void EnsurePaidIncome(Income income, string operation)
        {
            if (!income.IsPaid)
                throw new InvalidOperationException(
                    $"Income '{income.Id}' is unpaid. Use the company invoice contract instead of {operation}.");
        }
    }
}
