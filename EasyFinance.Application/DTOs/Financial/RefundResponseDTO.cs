using System;

namespace EasyFinance.Application.DTOs.Financial
{
    public class RefundResponseDTO : BaseFinancialDTO
    {
        public Guid Id { get; set; }
        public Guid? ExpenseItemId { get; set; }
    }
}
