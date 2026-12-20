using System;

namespace EasyFinance.Application.DTOs.Financial
{
    /// <summary>
    /// Derived state of a company invoice. Unpaid invoices whose due date is before the
    /// backend's current calendar date are Overdue; the state is computed on read and never
    /// stored.
    /// </summary>
    public enum CompanyInvoiceStatus
    {
        Unpaid,
        Overdue,
        Paid
    }

    /// <summary>
    /// Create/update payload of the dedicated company invoice routes. Payment status and the
    /// received date are intentionally absent: only the pay/reverse actions change them.
    /// </summary>
    public class CompanyInvoiceRequestDTO
    {
        public string Name { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public string ClientName { get; set; }
        public DateOnly InvoiceDate { get; set; }
        public DateOnly? DueDate { get; set; }
    }

    /// <summary>
    /// Company invoice as exposed by the dedicated routes. ReceivedDate is null while the
    /// invoice is unpaid; the generic income Date is never reused for an unpaid invoice.
    /// </summary>
    public class CompanyInvoiceResponseDTO
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public string ClientName { get; set; }
        public DateOnly InvoiceDate { get; set; }
        public DateOnly? DueDate { get; set; }
        public bool IsPaid { get; set; }
        public DateOnly? ReceivedDate { get; set; }
        public CompanyInvoiceStatus Status { get; set; }
    }

    /// <summary>
    /// Project-scoped, all-time invoice summary: outstanding and overdue totals plus the
    /// average number of days between invoice date and received date across paid invoices.
    /// </summary>
    public class CompanyInvoiceSummaryResponseDTO
    {
        public int UnpaidCount { get; set; }
        public decimal UnpaidAmount { get; set; }
        public int OverdueCount { get; set; }
        public decimal OverdueAmount { get; set; }
        public int PaidCount { get; set; }
        public decimal? AveragePaymentDays { get; set; }
    }
}
