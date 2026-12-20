using System;
using EasyFinance.Domain.Financial;

namespace EasyFinance.Common.Tests.Financial
{
    public class IncomeBuilder : BaseFinancialBuilder<Income>
    {
        public IncomeBuilder() : base(new Income())
        {
        }

        /// <summary>
        /// Turns the default paid income into an unpaid invoice (no received date) with the
        /// given original invoice date.
        /// </summary>
        public IncomeBuilder AsUnpaid(DateOnly? invoiceDate = null)
        {
            this.entity.ReversePayment();
            this.entity.SetInvoiceDate(invoiceDate);
            return this;
        }

        public IncomeBuilder AddClientName(string clientName)
        {
            this.entity.SetClientName(clientName);
            return this;
        }

        public IncomeBuilder AddInvoiceDate(DateOnly? invoiceDate)
        {
            this.entity.SetInvoiceDate(invoiceDate);
            return this;
        }

        public IncomeBuilder AddDueDate(DateOnly? dueDate)
        {
            this.entity.SetDueDate(dueDate);
            return this;
        }
    }
}
