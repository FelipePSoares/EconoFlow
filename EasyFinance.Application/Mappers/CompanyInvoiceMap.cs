using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;

namespace EasyFinance.Application.Mappers
{
    public static class CompanyInvoiceMap
    {
        public static IEnumerable<CompanyInvoiceResponseDTO> ToCompanyInvoiceDTO(this IEnumerable<Income> incomes)
            => incomes.Select(income => income.ToCompanyInvoiceDTO());

        public static CompanyInvoiceResponseDTO ToCompanyInvoiceDTO(this Income income)
        {
            ArgumentNullException.ThrowIfNull(income);

            if (!income.InvoiceDate.HasValue)
                throw new InvalidOperationException(
                    $"Income '{income.Id}' is not an invoice record. Only incomes with an invoice date belong to the company invoice contract.");

            var status = income.IsPaid
                ? CompanyInvoiceStatus.Paid
                : income.DueDate.HasValue && income.DueDate.Value < SystemClock.TodayDate
                    ? CompanyInvoiceStatus.Overdue
                    : CompanyInvoiceStatus.Unpaid;

            return new CompanyInvoiceResponseDTO
            {
                Id = income.Id,
                Name = income.Name,
                Amount = income.Amount,
                ClientName = income.ClientName,
                InvoiceDate = income.InvoiceDate.Value,
                DueDate = income.DueDate,
                IsPaid = income.IsPaid,
                ReceivedDate = income.IsPaid ? income.Date : null,
                Status = status
            };
        }
    }
}
