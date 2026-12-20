using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Domain;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Account;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Domain.Shared;
using EasyFinance.Domain.Support;
using EasyFinance.Persistence.DatabaseContext;
using Microsoft.EntityFrameworkCore;

namespace EasyFinance.Persistence.Repositories
{
    public class UnitOfWork : IUnitOfWork, IDisposable
    {
        private bool disposed = false;
        private readonly EasyFinanceDatabaseContext context;
        private readonly Lazy<IGenericRepository<Project>> projectRepository;
        private readonly Lazy<IGenericRepository<Plan>> planRepository;
        private readonly Lazy<IGenericRepository<PlanEntry>> planEntryRepository;
        private readonly Lazy<IGenericRepository<DeductibleGroup>> deductibleGroupRepository;
        private readonly Lazy<IGenericRepository<DeductibleGroupExpense>> deductibleGroupExpenseRepository;
        private readonly Lazy<IGenericRepository<UserProject>> userProjectRepository;
        private readonly Lazy<IGenericRepository<Income>> incomeRepository;
        private readonly Lazy<IGenericRepository<Category>> categoryRepository;
        private readonly Lazy<IGenericRepository<Expense>> expenseRepository;
        private readonly Lazy<IGenericRepository<ExpenseItem>> expenseItemRepository;
        private readonly Lazy<IGenericRepository<Refund>> refundRepository;
        private readonly Lazy<IGenericRepository<Attachment>> attachmentRepository;
        private readonly Lazy<IGenericRepository<ContactUs>> contactUsRepository;
        private readonly Lazy<IGenericRepository<Notification>> notificationRepository;
        private readonly Lazy<IGenericRepository<WebPushSubscription>> webPushSubscriptionRepository;
        private readonly Lazy<IGenericRepository<ExpoPushToken>> expoPushTokenRepository;

        public UnitOfWork(EasyFinanceDatabaseContext dbContext)
        {
            this.context = dbContext;
            this.projectRepository = new Lazy<IGenericRepository<Project>>(() => new GenericRepository<Project>(this.context));
            this.planRepository = new Lazy<IGenericRepository<Plan>>(() => new GenericRepository<Plan>(this.context));
            this.planEntryRepository = new Lazy<IGenericRepository<PlanEntry>>(() => new GenericRepository<PlanEntry>(this.context));
            this.deductibleGroupRepository = new Lazy<IGenericRepository<DeductibleGroup>>(() => new GenericRepository<DeductibleGroup>(this.context));
            this.deductibleGroupExpenseRepository = new Lazy<IGenericRepository<DeductibleGroupExpense>>(() => new GenericRepository<DeductibleGroupExpense>(this.context));
            this.userProjectRepository = new Lazy<IGenericRepository<UserProject>>(() => new GenericRepository<UserProject>(this.context));
            this.incomeRepository = new Lazy<IGenericRepository<Income>>(() => new GenericRepository<Income>(this.context));
            this.categoryRepository = new Lazy<IGenericRepository<Category>>(() => new GenericRepository<Category>(this.context));
            this.expenseRepository = new Lazy<IGenericRepository<Expense>>(() => new GenericRepository<Expense>(this.context));
            this.expenseItemRepository = new Lazy<IGenericRepository<ExpenseItem>>(() => new GenericRepository<ExpenseItem>(this.context));
            this.refundRepository = new Lazy<IGenericRepository<Refund>>(() => new GenericRepository<Refund>(this.context));
            this.attachmentRepository = new Lazy<IGenericRepository<Attachment>>(() => new GenericRepository<Attachment>(this.context));
            this.contactUsRepository = new Lazy<IGenericRepository<ContactUs>>(() => new GenericRepository<ContactUs>(this.context));
            this.notificationRepository = new Lazy<IGenericRepository<Notification>>(() => new GenericRepository<Notification>(this.context));
            this.webPushSubscriptionRepository = new Lazy<IGenericRepository<WebPushSubscription>>(() => new GenericRepository<WebPushSubscription>(this.context));
            this.expoPushTokenRepository = new Lazy<IGenericRepository<ExpoPushToken>>(() => new GenericRepository<ExpoPushToken>(this.context));
        }

        public IGenericRepository<Project> ProjectRepository => this.projectRepository.Value;
        public IGenericRepository<Plan> PlanRepository => this.planRepository.Value;
        public IGenericRepository<PlanEntry> PlanEntryRepository => this.planEntryRepository.Value;
        public IGenericRepository<DeductibleGroup> DeductibleGroupRepository => this.deductibleGroupRepository.Value;
        public IGenericRepository<DeductibleGroupExpense> DeductibleGroupExpenseRepository => this.deductibleGroupExpenseRepository.Value;
        public IGenericRepository<UserProject> UserProjectRepository => this.userProjectRepository.Value;
        public IGenericRepository<Income> IncomeRepository => this.incomeRepository.Value;
        public IGenericRepository<Category> CategoryRepository => this.categoryRepository.Value;
        public IGenericRepository<Expense> ExpenseRepository => this.expenseRepository.Value;
        public IGenericRepository<ExpenseItem> ExpenseItemRepository => this.expenseItemRepository.Value;
        public IGenericRepository<Refund> RefundRepository => this.refundRepository.Value;
        public IGenericRepository<Attachment> AttachmentRepository => this.attachmentRepository.Value;
        public IGenericRepository<ContactUs> ContactUsRepository => this.contactUsRepository.Value;
        public IGenericRepository<Notification> NotificationRepository => this.notificationRepository.Value;
        public IGenericRepository<WebPushSubscription> WebPushSubscriptionRepository => this.webPushSubscriptionRepository.Value;
        public IGenericRepository<ExpoPushToken> ExpoPushTokenRepository => this.expoPushTokenRepository.Value;

        public async Task CommitAsync()
        {
            var currentDateTime = SystemClock.UtcNowDateTime;
            var entries = this.context.ChangeTracker.Entries();

            // get a list of all Modified entries which implement the BaseEntity
            var updatedEntries = entries.Where(e => e.Entity is BaseEntity)
                    .Where(e => e.State == EntityState.Modified)
                    .ToList();

            updatedEntries.ForEach(e =>
            {
                ((BaseEntity)e.Entity).SetModifiedAt(currentDateTime);
            });

            // get a list of all Added entries which implement the BaseEntity
            var addedEntries = entries.Where(e => e.Entity is BaseEntity)
                    .Where(e => e.State == EntityState.Added)
                    .ToList();

            addedEntries.ForEach(e =>
            {
                ((BaseEntity)e.Entity).SetCreatedDate(currentDateTime);
                ((BaseEntity)e.Entity).SetModifiedAt(currentDateTime);
            });

            await this.context.SaveChangesAsync();
        }
        public ICollection<Guid> GetAffectedUsers(params EntityState[] entityStates)
        {
            var entries = this.context.ChangeTracker.Entries();

            var updatedUsers = entries
                .Where(e =>
                    e.Entity is UserProject userProject &&
                    userProject.User != null &&
                    entityStates.Contains(e.State))
                .Select(e => ((UserProject)e.Entity).User.Id)
                .Distinct()
                .ToList();

            return updatedUsers;
        }

        protected virtual void Dispose(bool disposing)
        {
            if (!this.disposed)
            {
                if (disposing)
                {
                    this.context.Dispose();
                }
            }
            this.disposed = true;
        }

        public void Dispose()
        {
            Dispose(true);
            GC.SuppressFinalize(this);
        }
    }
}
