using System;
using System.Collections.Generic;
using System.Linq;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.FinancialProject;
using EasyFinance.Persistence.DatabaseContext;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Xunit;

namespace EasyFinance.Application.Tests
{
    /// <summary>
    /// Reads the PostgreSQL design-time model and the compiled migration without a database.
    /// The model tests pin the column shapes and the index the paid-only/invoice queries
    /// rely on; the migration tests pin the backfill semantics for existing rows (existing
    /// projects stay personal, existing incomes stay paid) and that only one migration
    /// carries this feature.
    /// </summary>
    public class CompanyProjectsPersistenceModelTests
    {
        private const string ActiveProvider = "Npgsql.EntityFrameworkCore.PostgreSQL";
        private const string MigrationSuffix = "_AddCompanyProjectsAndInvoices";

        private static EasyFinanceDatabaseContext CreateContext()
        {
            var options = new DbContextOptionsBuilder<EasyFinanceDatabaseContext>()
                .UseNpgsql("Host=localhost;Port=5433;Database=model_only;Username=x;Password=x")
                .Options;

            return new EasyFinanceDatabaseContext(options);
        }

        private static IModel DesignTimeModel(EasyFinanceDatabaseContext context)
            => context.GetService<IDesignTimeModel>().Model;

        private static Migration LoadFeatureMigration(IMigrationsAssembly assembly)
        {
            var migrationId = assembly.Migrations.Keys
                .Should().ContainSingle(id => id.EndsWith(MigrationSuffix, StringComparison.Ordinal)).Subject;

            return assembly.CreateMigration(assembly.Migrations[migrationId], ActiveProvider);
        }

        private static IReadOnlyList<MigrationOperation> UpOperations()
        {
            using var context = CreateContext();
            return LoadFeatureMigration(context.GetService<IMigrationsAssembly>()).UpOperations;
        }

        private static IReadOnlyList<MigrationOperation> DownOperations()
        {
            using var context = CreateContext();
            return LoadFeatureMigration(context.GetService<IMigrationsAssembly>()).DownOperations;
        }

        [Fact]
        public void Project_IsCompany_ShouldBeARequiredBooleanDefaultingToFalse()
        {
            using var context = CreateContext();
            var property = DesignTimeModel(context).FindEntityType(typeof(Project))!.FindProperty(nameof(Project.IsCompany));

            property.Should().NotBeNull();
            property!.IsNullable.Should().BeFalse();
            property.GetColumnType().Should().Be("boolean");
            property.GetDefaultValue().Should().Be(false);
        }

        [Fact]
        public void Income_IsPaid_ShouldBeARequiredBooleanDefaultingToTrue()
        {
            using var context = CreateContext();
            var property = DesignTimeModel(context).FindEntityType(typeof(Income))!.FindProperty(nameof(Income.IsPaid));

            property.Should().NotBeNull();
            property!.IsNullable.Should().BeFalse();
            property.GetColumnType().Should().Be("boolean");
            property.GetDefaultValue().Should().Be(true);
            property.Sentinel.Should().Be(true,
                "false is a meaningful persisted value (an unpaid invoice): with the CLR-default sentinel EF would omit it from inserts and the database default true would mark every unpaid invoice paid");
        }

        [Fact]
        public void Income_InvoiceMetadata_ShouldBeNullableAndBounded()
        {
            using var context = CreateContext();
            var income = DesignTimeModel(context).FindEntityType(typeof(Income))!;

            var clientName = income.FindProperty(nameof(Income.ClientName));
            clientName.Should().NotBeNull();
            clientName!.IsNullable.Should().BeTrue();
            clientName.GetMaxLength().Should().Be(150);

            var invoiceDate = income.FindProperty(nameof(Income.InvoiceDate));
            invoiceDate.Should().NotBeNull();
            invoiceDate!.IsNullable.Should().BeTrue();
            invoiceDate.GetColumnType().Should().Be("date");

            var dueDate = income.FindProperty(nameof(Income.DueDate));
            dueDate.Should().NotBeNull();
            dueDate!.IsNullable.Should().BeTrue();
            dueDate.GetColumnType().Should().Be("date");
        }

        [Fact]
        public void Incomes_ShouldHaveAnIndexSupportingPaidOnlyProjectQueries()
        {
            using var context = CreateContext();
            var income = DesignTimeModel(context).FindEntityType(typeof(Income))!;

            var index = income.GetIndexes().Should().ContainSingle(index =>
                index.Properties.Select(property => property.Name)
                    .SequenceEqual(new[] { "ProjectId", nameof(Income.IsPaid), nameof(Income.Date) })).Subject;

            index.IsUnique.Should().BeFalse();
        }

        [Fact]
        public void TheCompanyProjectsMigration_ShouldAddExactlyTheFiveColumnsWithSafeBackfillDefaults()
        {
            var operations = UpOperations();
            var addedColumns = operations.OfType<AddColumnOperation>().ToList();

            addedColumns.Should().HaveCount(5);

            var isCompany = addedColumns.Should()
                .ContainSingle(column => column.Table == "Projects" && column.Name == nameof(Project.IsCompany)).Subject;
            isCompany.ColumnType.Should().Be("boolean");
            isCompany.IsNullable.Should().BeFalse();
            isCompany.DefaultValue.Should().Be(false, "existing projects are personal");

            var isPaid = addedColumns.Should()
                .ContainSingle(column => column.Table == "Incomes" && column.Name == nameof(Income.IsPaid)).Subject;
            isPaid.ColumnType.Should().Be("boolean");
            isPaid.IsNullable.Should().BeFalse();
            isPaid.DefaultValue.Should().Be(true, "existing incomes are paid");

            var clientName = addedColumns.Should()
                .ContainSingle(column => column.Table == "Incomes" && column.Name == nameof(Income.ClientName)).Subject;
            clientName.IsNullable.Should().BeTrue();
            clientName.MaxLength.Should().Be(150);

            foreach (var name in new[] { nameof(Income.InvoiceDate), nameof(Income.DueDate) })
            {
                var column = addedColumns.Should()
                    .ContainSingle(c => c.Table == "Incomes" && c.Name == name).Subject;
                column.ColumnType.Should().Be("date");
                column.IsNullable.Should().BeTrue();
            }
        }

        [Fact]
        public void TheCompanyProjectsMigration_ShouldCreateThePaidOnlyQueryIndex()
        {
            var operations = UpOperations();

            var index = operations.OfType<CreateIndexOperation>().Should().ContainSingle().Subject;
            index.Table.Should().Be("Incomes");
            index.Columns.Should().Equal("ProjectId", nameof(Income.IsPaid), nameof(Income.Date));
            index.IsUnique.Should().BeFalse();
        }

        [Fact]
        public void TheCompanyProjectsMigration_ShouldBeReversible()
        {
            var operations = DownOperations();

            operations.OfType<DropIndexOperation>().Should().ContainSingle(index => index.Table == "Incomes");
            operations.OfType<DropColumnOperation>().Select(column => column.Name).Should().BeEquivalentTo(
                nameof(Project.IsCompany),
                nameof(Income.IsPaid),
                nameof(Income.ClientName),
                nameof(Income.InvoiceDate),
                nameof(Income.DueDate));
        }
    }
}
