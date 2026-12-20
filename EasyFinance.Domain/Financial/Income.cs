using System;
using System.Collections.Generic;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using FpsSoftware.Chassis;

namespace EasyFinance.Domain.Financial
{
    public class Income : BaseFinancial
    {
        private Income() { }

        public bool IsDeleted { get; private set; }

        /// <summary>
        /// True for a paid/accounting income, which is the historical behaviour and the
        /// default for new incomes. An unpaid invoice is created with isPaid:false through
        /// the dedicated company invoice flow and carries no received date until it is
        /// explicitly marked as paid.
        /// </summary>
        public bool IsPaid { get; private set; } = true;

        /// <summary>Optional client name of a company invoice.</summary>
        public string ClientName { get; private set; }

        /// <summary>
        /// The original invoice date. It is required for an unpaid invoice and is preserved
        /// when the invoice is marked as paid. Null for paid incomes that are not invoices.
        /// </summary>
        public DateOnly? InvoiceDate { get; private set; }

        /// <summary>Optional due date of a company invoice. Overdue is derived from it on read.</summary>
        public DateOnly? DueDate { get; private set; }

        public void SetDeleted() => IsDeleted = true;
        public void SetRestored() => IsDeleted = false;

        public Income(
            string name = "default",
            DateOnly date = default,
            decimal amount = default,
            User createdBy = default,
            ICollection<Attachment> attachments = default,
            bool isPaid = true,
            string clientName = null,
            DateOnly? invoiceDate = null,
            DateOnly? dueDate = null)
            : base(name, date, amount, createdBy, attachments)
        {
            IsPaid = isPaid;

            // An unpaid invoice has no received date. Date stays non-nullable in the schema,
            // so the "not received yet" state is the default sentinel, never today's date.
            if (!isPaid)
                SetDate(default);

            SetClientName(clientName);
            SetInvoiceDate(invoiceDate);
            SetDueDate(dueDate);
        }

        /// <summary>
        /// Marks the invoice as fully paid and records the backend's current calendar date
        /// as the received (accounting) date. Marking an already-paid income paid again is a
        /// no-op, so its original received date is preserved.
        /// </summary>
        public void MarkAsPaid()
        {
            if (IsPaid)
                return;

            SetDate(SystemClock.TodayDate);
            IsPaid = true;
        }

        /// <summary>
        /// Reverses a payment: the income is no longer earned income and has no received
        /// date. The invoice metadata is preserved so it remains a valid unpaid invoice.
        /// Reversing an unpaid income is a no-op.
        /// </summary>
        public void ReversePayment()
        {
            if (!IsPaid)
                return;

            IsPaid = false;
            SetDate(default);
        }

        public void SetClientName(string clientName) => ClientName = clientName;

        public void SetInvoiceDate(DateOnly? invoiceDate) => InvoiceDate = invoiceDate;

        public void SetDueDate(DateOnly? dueDate) => DueDate = dueDate;

        protected override void ValidateDate(AppResponse response)
        {
            // An unpaid invoice has no received date: Date is the default sentinel and must
            // not be judged by the received-date rules. Its invoice date has its own rules.
            if (IsPaid)
                base.ValidateDate(response);
        }

        public override AppResponse Validate
        {
            get
            {
                var response = base.Validate;

                if (string.IsNullOrEmpty(Name))
                    response.AddErrorMessage(nameof(Name), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(Name)));

                if (!string.IsNullOrEmpty(Name) && Name.Length > PropertyMaxLengths.GetMaxLength(PropertyType.IncomeName))
                    response.AddErrorMessage(nameof(Name),
                        string.Format(ValidationMessages.PropertyMaxLength,
                        nameof(Name),
                        PropertyMaxLengths.GetMaxLength(PropertyType.IncomeName)));

                if (IsPaid && Date > SystemClock.TodayDate.AddDays(1) && Amount > 0)
                    response.AddErrorMessage(nameof(Date), ValidationMessages.CantAddFutureIncome);

                if (!string.IsNullOrEmpty(ClientName) && ClientName.Length > PropertyMaxLengths.GetMaxLength(PropertyType.IncomeClientName))
                    response.AddErrorMessage(nameof(ClientName),
                        string.Format(ValidationMessages.PropertyMaxLength,
                        nameof(ClientName),
                        PropertyMaxLengths.GetMaxLength(PropertyType.IncomeClientName)));

                ValidateInvoiceFields(response);

                return response;
            }
        }

        private void ValidateInvoiceFields(AppResponse response)
        {
            if (!IsPaid)
            {
                if (!InvoiceDate.HasValue || InvoiceDate.Value == default)
                    response.AddErrorMessage(nameof(InvoiceDate), ValidationMessages.InvoiceDateRequired);
                else if (InvoiceDate.Value > SystemClock.TodayDate)
                    response.AddErrorMessage(nameof(InvoiceDate), ValidationMessages.InvoiceDateCantBeInFuture);

                if (Date != default)
                    response.AddErrorMessage(nameof(Date), ValidationMessages.UnpaidIncomeCantHaveReceivedDate);
            }
            else if (InvoiceDate.HasValue)
            {
                if (InvoiceDate.Value == default)
                    response.AddErrorMessage(nameof(InvoiceDate), ValidationMessages.InvoiceDateRequired);
                else if (InvoiceDate.Value > Date)
                    response.AddErrorMessage(nameof(InvoiceDate), ValidationMessages.InvoiceDateAfterReceivedDate);
            }

            if (InvoiceDate.HasValue && InvoiceDate.Value != default && DueDate.HasValue && DueDate.Value < InvoiceDate.Value)
                response.AddErrorMessage(nameof(DueDate), ValidationMessages.DueDateBeforeInvoiceDate);
        }
    }
}
