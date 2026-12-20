using System;
using System.Collections.Generic;
using System.Linq;
using AutoFixture;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.Features.AccessControlService;
using EasyFinance.Application.Features.AttachmentService;
using EasyFinance.Application.Features.CallbackService;
using EasyFinance.Application.Features.CategoryService;
using EasyFinance.Application.Features.CompanyInvoiceService;
using EasyFinance.Application.Features.EmailService;
using EasyFinance.Application.Features.ExpenseItemService;
using EasyFinance.Application.Features.ExpenseService;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Application.Features.NotificationService;
using EasyFinance.Application.Features.PlanService;
using EasyFinance.Application.Features.ProjectService;
using EasyFinance.Application.Features.RefundService;
using EasyFinance.Application.Features.TaxYearService;
using EasyFinance.Common.Tests.AccessControl;
using EasyFinance.Common.Tests.Financial;
using EasyFinance.Common.Tests.FinancialProject;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Domain.Shared;
using EasyFinance.Persistence.DatabaseContext;
using EasyFinance.Persistence.Repositories;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using Xunit;

namespace EasyFinance.Common.Tests
{
    public class BaseTests : IDisposable
    {
        /// <summary>
        /// The bucket the test storage reads and writes. Object storage is the only attachment
        /// backend, so attachment tests assert against the stored objects in this bucket rather
        /// than against files on disk.
        /// </summary>
        protected const string TestAttachmentBucket = "test-attachments";

        /// <summary>
        /// The object storage the prepared service graph writes to. Object storage is the only
        /// attachment backend, so a test that asserts an upload was stored reads it here rather
        /// than looking for a file: it is the same instance the services were resolved with.
        /// </summary>
        protected FakeMinioS3Client AttachmentStorage { get; } = new();

        private readonly object fixtureLock = new();
        private Fixture? fixture;
        private string? currentDbName;

        protected ServiceProvider serviceProvider = null!;
        protected User user1 = null!;
        protected User user2 = null!;
        protected User user3 = null!;
        protected Project project1 = null!;
        protected Project project2 = null!;
        protected Project project3 = null!;
        protected Mock<INotificationService> notificationServiceMock = new();
        protected Mock<IEmailService> emailServiceMock = new();
        protected Mock<ICallbackService> callbackServiceMock = new();

        protected Fixture Fixture
        {
            get
            {
                lock (fixtureLock)
                {
                    if (fixture == null)
                    {
                        fixture = new Fixture();
                        fixture.Behaviors.OfType<ThrowingRecursionBehavior>().ToList().ForEach(b => fixture.Behaviors.Remove(b));
                        fixture.Behaviors.Add(new OmitOnRecursionBehavior());
                    }

                    return fixture;
                }
            }
        }

        protected void PrepareInMemoryDatabase()
        {
            CleanupInMemoryDatabase();
            currentDbName = $"TestDb_{Guid.NewGuid():N}";

            var services = new ServiceCollection();
            services.AddDbContext<EasyFinanceDatabaseContext>(options =>
                options.UseInMemoryDatabase(currentDbName));

            services.AddScoped<IUnitOfWork, UnitOfWork>();
            services.AddScoped<IProjectService, ProjectService>();
            services.AddScoped<IAccessControlReadRepository, AccessControlReadRepository>();
            services.AddScoped<IAccessControlService, AccessControlService>();
            services.AddScoped<IPlanService, PlanService>();
            services.AddScoped<IExpenseService, ExpenseService>();
            services.AddScoped<IExpenseItemService, ExpenseItemService>();
            services.AddScoped<IRefundService, RefundService>();
            services.AddScoped<ITaxYearService, TaxYearService>();
            services.AddScoped<IAttachmentService, AttachmentService>();
            services.AddSingleton<IMinioS3Client>(this.AttachmentStorage);
            services.AddSingleton<IAttachmentStorageService>(sp => new MinioAttachmentStorageService(
                sp.GetRequiredService<IMinioS3Client>(), TestAttachmentBucket));
            services.AddScoped<IIncomeService, IncomeService>();
            services.AddScoped<ICompanyInvoiceService, CompanyInvoiceService>();
            services.AddScoped<ICategoryService, CategoryService>();
            services.AddSingleton(notificationServiceMock.Object);
            services.AddSingleton(emailServiceMock.Object);
            services.AddSingleton(callbackServiceMock.Object);
            services.AddLogging();

            services.AddIdentityCore<User>()
                    .AddEntityFrameworkStores<EasyFinanceDatabaseContext>();

            serviceProvider = services.BuildServiceProvider();

            using var scope = serviceProvider.CreateScope();
            var scopedServices = scope.ServiceProvider;
            var unitOfWork = scopedServices.GetRequiredService<IUnitOfWork>();
            var userManager = scopedServices.GetRequiredService<UserManager<User>>();
            var context = scopedServices.GetRequiredService<EasyFinanceDatabaseContext>();

            context.Database.EnsureDeleted();
            context.Database.EnsureCreated();

            user1 = new UserBuilder().Build();
            userManager.CreateAsync(user1, "Passw0rd!").GetAwaiter().GetResult();
            user2 = new UserBuilder().Build();
            userManager.CreateAsync(user2, "Passw0rd!").GetAwaiter().GetResult();
            user3 = new UserBuilder().Build();
            userManager.CreateAsync(user3, "Passw0rd!").GetAwaiter().GetResult();

            var expenseItem1 = new ExpenseItemBuilder().AddName("Expense Item").AddCreatedBy(user3).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            var expense1 = new ExpenseBuilder().AddName("Expense").AddCreatedBy(user2).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            expense1.SetItems([expenseItem1]);
            var category1 = new CategoryBuilder().AddName("Category").AddExpenses(new List<Expense>() { expense1 }).Build();
            var income1 = new IncomeBuilder().AddName("Income").AddCreatedBy(user1).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            project1 = unitOfWork.ProjectRepository.InsertOrUpdate(new ProjectBuilder().AddCategory(category1).AddIncome(income1).Build()).Data;

            var expenseItem2 = new ExpenseItemBuilder().AddName("Expense Item").AddCreatedBy(user2).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            var expense2 = new ExpenseBuilder().AddName("Expense").AddCreatedBy(user1).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            expense2.SetItems([expenseItem2]);
            var category2 = new CategoryBuilder().AddName("Category").AddExpenses(new List<Expense>() { expense2 }).Build();
            var income2 = new IncomeBuilder().AddName("Income").AddCreatedBy(user2).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            project2 = unitOfWork.ProjectRepository.InsertOrUpdate(new ProjectBuilder().AddCategory(category2).AddIncome(income2).Build()).Data;

            var expenseItem3 = new ExpenseItemBuilder().AddName("Expense Item").AddCreatedBy(user1).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            var expense3 = new ExpenseBuilder().AddName("Expense").AddCreatedBy(user3).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            expense3.SetItems([expenseItem3]);
            var category3 = new CategoryBuilder().AddName("Category").AddExpenses(new List<Expense>() { expense3 }).Build();
            var income3 = new IncomeBuilder().AddName("Income").AddCreatedBy(user3).AddDate(SystemClock.TodayDate.AddDays(-1)).Build();
            project3 = unitOfWork.ProjectRepository.InsertOrUpdate(new ProjectBuilder().AddCategory(category3).AddIncome(income3).Build()).Data;

            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project1).AddUser(user1).AddRole(Role.Admin).AddAccepted().Build());
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project2).AddUser(user1).AddRole(Role.Admin).AddAccepted().Build());
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project3).AddUser(user1).AddRole(Role.Admin).AddAccepted().Build());

            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project1).AddUser(user2).AddRole(Role.Manager).AddAccepted().Build());
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project2).AddUser(user2).AddRole(Role.Viewer).AddAccepted().Build());
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project3).AddUser(user2).AddRole(Role.Admin).AddAccepted().Build());

            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project1).AddUser(user3).AddRole(Role.Viewer).AddAccepted().Build());
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project2).AddUser(user3).AddRole(Role.Viewer).AddAccepted().Build());
            unitOfWork.UserProjectRepository.InsertOrUpdate(new UserProjectBuilder().AddProject(project3).AddUser(user3).AddRole(Role.Viewer).AddAccepted().Build());

            unitOfWork.CommitAsync().GetAwaiter().GetResult();
        }

        private void CleanupInMemoryDatabase()
        {
            if (serviceProvider == null || string.IsNullOrWhiteSpace(currentDbName))
                return;

            try
            {
                using var scope = serviceProvider.CreateScope();
                var context = scope.ServiceProvider.GetRequiredService<EasyFinanceDatabaseContext>();
                context.Database.EnsureDeleted();
            }
            finally
            {
                serviceProvider.Dispose();
                currentDbName = null;
            }
        }

        public void Dispose()
        {
            CleanupInMemoryDatabase();
            GC.SuppressFinalize(this);
        }

        public static TheoryData<DateOnly> OlderDates =>
            [
                SystemClock.TodayDate.AddYears(-5).AddDays(-2),
                SystemClock.TodayDate.AddYears(-15),
                SystemClock.TodayDate.AddYears(-200)
            ];

        public static TheoryData<DateOnly> FutureDates =>
            [
                SystemClock.TodayDate.AddDays(2),
                SystemClock.TodayDate.AddDays(5)
            ];
    }
}
