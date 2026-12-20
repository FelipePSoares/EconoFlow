using System;
using System.Collections.Generic;

namespace EasyFinance.Application.DTOs.Financial
{
    public class ExpenseResponseDTO : BaseExpenseResponseDTO
    {
        public Guid Id { get; set; }
        public int Budget { get; set; }
        public decimal RefundedAmount { get; set; }
        public decimal NetAmount { get; set; }
        public ICollection<RefundResponseDTO> Refunds { get; set; } = new List<RefundResponseDTO>();
        public ICollection<AttachmentResponseDTO> Attachments { get; set; } = new List<AttachmentResponseDTO>();
    }
}
