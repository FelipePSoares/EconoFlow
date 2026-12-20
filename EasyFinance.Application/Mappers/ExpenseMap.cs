using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Domain.Financial;

namespace EasyFinance.Application.Mappers
{
    public static class ExpenseMap
    {
        public static IEnumerable<ExpenseResponseDTO> ToDTO(this ICollection<Expense> expenses) => expenses.Select(p => p.ToDTO());
        public static IEnumerable<ExpenseResponseDTO> ToDTO(this IEnumerable<Expense> expenses) => expenses.Select(p => p.ToDTO());

        public static ExpenseResponseDTO ToDTO(this Expense expense)
        {
            ArgumentNullException.ThrowIfNull(expense);

            return new ExpenseResponseDTO()
            {
                Id = expense.Id,
                Name = expense.Name,
                Date = expense.Date,
                Amount = expense.Amount,
                RefundedAmount = expense.RefundedAmount,
                NetAmount = expense.NetAmount,
                Refunds = expense.Refunds.Where(r => !r.IsDeleted).Select(r => r.ToDTO()).ToList(),
                Budget = expense.Budget,
                IsDeductible = expense.IsDeductible,
                Attachments = expense.Attachments.ToAttachmentDTO(),
                Items = expense.Items.ToDTO(),
            };
        }

        public static ExpenseRequestDTO ToRequestDTO(this Expense expense)
        {
            ArgumentNullException.ThrowIfNull(expense);

            return new ExpenseRequestDTO()
            {
                Name = expense.Name,
                Date = expense.Date,
                Amount = expense.Amount,
                Budget = expense.Budget,
                IsDeductible = expense.IsDeductible,
                TemporaryAttachmentIds = [],
                Items = expense.Items.ToRequestDTO(),
            };
        }

        public static ICollection<Expense> FromDTO(this ICollection<ExpenseRequestDTO> expenseDTO, IList<Expense> expenses = null)
            => expenseDTO.Select((expenseDTO, index) =>
            {
                if (expenses != null && index < expenses.Count)
                    return expenseDTO.FromDTO(expenses[index]);

                return expenseDTO.FromDTO();
            }).ToList();

        public static Expense FromDTO(this ExpenseRequestDTO expenseDTO, Expense expense = null)
        {
            ArgumentNullException.ThrowIfNull(expenseDTO);

            if (expense != null)
            {
                expense.SetName(expenseDTO.Name);
                expense.SetBudget(expenseDTO.Budget);
                expense.SetAmount(expenseDTO.Amount);
                expense.SetDate(expenseDTO.Date);
                expense.SetIsDeductible(expenseDTO.IsDeductible);
                if (expenseDTO.Items != null)
                    expense.SetItems(expenseDTO.Items.FromDTO(expense.Items?.ToList()));
                return expense;
            }

            return new Expense(
                expenseDTO.Name,
                expenseDTO.Date,
                expenseDTO.Amount,
                budget: expenseDTO.Budget,
                isDeductible: expenseDTO.IsDeductible,
                items: expenseDTO.Items.FromDTO()
            );
        }
    }
}
