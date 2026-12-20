using EasyFinance.Domain.Financial;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EasyFinance.Persistence.Mapping.Financial
{
    public class IncomeConfiguration : BaseEntityConfiguration<Income>
    {
        public override void ConfigureEntity(EntityTypeBuilder<Income> builder)
        {
            builder.ToTable("Incomes");

            builder.HasQueryFilter(p => !p.IsDeleted);

            builder.Property(p => p.IsDeleted)
                .IsRequired()
                .HasDefaultValue(false);

            // Existing incomes are paid. The sentinel stays at true so a new unpaid invoice
            // (IsPaid = false, the CLR default for bool) is written explicitly instead of
            // being treated as "not set" and replaced by the database default.
            builder.Property(p => p.IsPaid)
                .IsRequired()
                .HasDefaultValue(true)
                .HasSentinel(true);

            builder.Property(p => p.ClientName)
                .HasMaxLength(150);

            builder.Property(p => p.InvoiceDate);

            builder.Property(p => p.DueDate);

            builder.Property(p => p.Name)
                .HasMaxLength(150)
                .IsRequired();
            builder.Property(p => p.Date).IsRequired();
            builder.Property(p => p.Amount)
                .HasPrecision(18, 2)
                .IsRequired();
            builder.Property(p => p.CreatorName)
                .HasMaxLength(513);

            builder.HasOne(p => p.CreatedBy)
                .WithMany();

            // Paid-only project queries (income lists and earned totals) filter by project,
            // payment status and received-date range; unpaid-invoice queries use the same
            // project + status prefix.
            builder.HasIndex("ProjectId", nameof(Income.IsPaid), nameof(Income.Date));
        }
    }
}
