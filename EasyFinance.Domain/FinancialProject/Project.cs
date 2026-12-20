using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using EasyFinance.Infrastructure;
using EasyFinance.Infrastructure.Validators;
using FpsSoftware.Chassis;

namespace EasyFinance.Domain.FinancialProject
{
    public class Project : BaseEntity
    {
        private Project() { }

        public Project(Guid id = default, string name = "default", string preferredCurrency = "EUR", ICollection<Category> categories = default, ICollection<Income> incomes = default, bool isCompany = false)
            : base(id)
        {
            SetName(name);
            SetCategories(categories ?? []);
            SetPreferredCurrency(preferredCurrency);
            SetIncomes(incomes ?? []);
            SetIsCompany(isCompany);
        }

        public string Name { get; private set; } = string.Empty;
        public bool IsArchived { get; private set; }
        public bool IsCompany { get; private set; }
        public string PreferredCurrency { get; private set; } = string.Empty;
        public ICollection<Category> Categories { get; private set; } = [];
        public ICollection<Income> Incomes { get; private set; } = [];
        public global::EasyFinance.Domain.FinancialProject.TaxYearType? TaxYearType { get; private set; }
        public int? TaxYearStartMonth { get; private set; }
        public int? TaxYearStartDay { get; private set; }
        public global::EasyFinance.Domain.FinancialProject.TaxYearLabeling? TaxYearLabeling { get; private set; }

        public override AppResponse Validate
        {
            get
            {
                var response = AppResponse.Success();

                if (string.IsNullOrEmpty(Name))
                    response.AddErrorMessage(nameof(Name), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(Name)));

                if (!string.IsNullOrEmpty(Name) && Name.Length > PropertyMaxLengths.GetMaxLength(PropertyType.ProjectName))
                    response.AddErrorMessage(nameof(Name),
                        string.Format(ValidationMessages.PropertyMaxLength,
                        nameof(Name),
                        PropertyMaxLengths.GetMaxLength(PropertyType.ProjectName)));

                if (string.IsNullOrEmpty(PreferredCurrency))
                    response.AddErrorMessage(nameof(PreferredCurrency), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(PreferredCurrency)));
                else if (!CurrencyValidator.IsValidCurrencyCode(PreferredCurrency))
                    response.AddErrorMessage(nameof(PreferredCurrency), ValidationMessages.InvalidCurrencyCode);

                if (TaxYearType.HasValue && TaxYearType.Value == global::EasyFinance.Domain.FinancialProject.TaxYearType.CustomStartMonth)
                {
                    if (!TaxYearStartMonth.HasValue || TaxYearStartMonth.Value < 1 || TaxYearStartMonth.Value > 12)
                        response.AddErrorMessage(nameof(TaxYearStartMonth), ValidationMessages.InvalidTaxYearStartMonth);

                    if (!TaxYearStartDay.HasValue || TaxYearStartDay.Value < 1)
                        response.AddErrorMessage(nameof(TaxYearStartDay), ValidationMessages.InvalidTaxYearStartDay);

                    if (!TaxYearLabeling.HasValue)
                        response.AddErrorMessage(nameof(TaxYearLabeling), string.Format(ValidationMessages.PropertyCantBeNullOrEmpty, nameof(TaxYearLabeling)));

                    if (TaxYearStartMonth.HasValue && TaxYearStartDay.HasValue)
                    {
                        var maxDaysInMonth = DateTime.DaysInMonth(2001, TaxYearStartMonth.Value);
                        if (TaxYearStartDay.Value > maxDaysInMonth)
                            response.AddErrorMessage(nameof(TaxYearStartDay), ValidationMessages.InvalidTaxYearStartDay);
                    }
                }

                var categoriesValidation = Categories.Select(c => c.Validate).ToList();
                if (categoriesValidation.Any(c => c.Failed))
                    response.AddErrorMessage(categoriesValidation.SelectMany(c => c.Messages.AddPrefix(nameof(this.Categories))));

                var incomesValidation = Incomes.Select(c => c.Validate).ToList();
                if (incomesValidation.Any(c => c.Failed))
                    response.AddErrorMessage(incomesValidation.SelectMany(c => c.Messages.AddPrefix(nameof(this.Incomes))));

                if (!IsCompany && Incomes.Any(i => !i.IsPaid && !i.IsDeleted))
                    response.AddErrorMessage(nameof(Incomes), ValidationMessages.PersonalProjectCantHaveUnpaidIncomes);

                return response;
            }
        }

        public void AddCategory(Category category)
        {
            Categories.Add(category ?? throw new ArgumentNullException(null, string.Format(ValidationMessages.PropertyCantBeNull, nameof(category))));
        }

        public void SetCategories(ICollection<Category> categories)
        {
            Categories = categories ?? throw new ArgumentNullException(null, string.Format(ValidationMessages.PropertyCantBeNull, nameof(categories)));
        }

        public void AddIncome(Income income)
        {
            Incomes.Add(income ?? throw new ArgumentNullException(null, string.Format(ValidationMessages.PropertyCantBeNull, nameof(income))));
        }

        public void SetIncomes(ICollection<Income> incomes)
        {
            Incomes = incomes ?? throw new ArgumentNullException(null, string.Format(ValidationMessages.PropertyCantBeNull, nameof(incomes)));
        }

        public void SetPreferredCurrency(string preferredCurrency)
        {
            PreferredCurrency = preferredCurrency;
        }

        public void SetTaxYearRule(
            global::EasyFinance.Domain.FinancialProject.TaxYearType taxYearType,
            int? taxYearStartMonth = null,
            int? taxYearStartDay = null,
            global::EasyFinance.Domain.FinancialProject.TaxYearLabeling? taxYearLabeling = null)
        {
            TaxYearType = taxYearType;

            if (taxYearType == global::EasyFinance.Domain.FinancialProject.TaxYearType.CalendarYear)
            {
                TaxYearStartMonth = null;
                TaxYearStartDay = null;
                TaxYearLabeling = null;
                return;
            }

            TaxYearStartMonth = taxYearStartMonth;
            TaxYearStartDay = taxYearStartDay ?? 1;
            TaxYearLabeling = taxYearLabeling ?? global::EasyFinance.Domain.FinancialProject.TaxYearLabeling.ByStartYear;
        }

        public void SetName(string name)
        {
            Name = name;
        }

        public void SetArchive()
        {
            IsArchived = true;
        }

        public void SetIsCompany(bool isCompany)
        {
            IsCompany = isCompany;
        }
    }
}
