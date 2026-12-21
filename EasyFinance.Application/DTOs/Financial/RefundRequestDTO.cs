using System;

namespace EasyFinance.Application.DTOs.Financial
{
    public class RefundRequestDTO : BaseFinancialDTO
    {
        public Guid? ExpenseItemId { get; set; }
    }
}
