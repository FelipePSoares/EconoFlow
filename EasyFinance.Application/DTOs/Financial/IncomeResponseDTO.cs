using System;
using System.Collections.Generic;

namespace EasyFinance.Application.DTOs.Financial
{
    public class IncomeResponseDTO : BaseFinancialDTO
    {
        public Guid Id { get; set; }
        public bool IsPaid { get; set; }
        public string ClientName { get; set; }
        public DateOnly? InvoiceDate { get; set; }
        public DateOnly? DueDate { get; set; }
        public ICollection<AttachmentResponseDTO> Attachments { get; set; } = new List<AttachmentResponseDTO>();
    }
}
