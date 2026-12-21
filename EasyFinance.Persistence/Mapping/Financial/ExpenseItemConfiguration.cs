using EasyFinance.Domain.Financial;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EasyFinance.Persistence.Mapping.Financial
{
    public class ExpenseItemConfiguration : BaseEntityConfiguration<ExpenseItem>
    {
        public override void ConfigureEntity(EntityTypeBuilder<ExpenseItem> builder)
        {
            builder.ToTable("ExpenseItems");

            builder.HasQueryFilter(p => !p.IsDeleted);

            builder.Property(p => p.IsDeleted)
                .IsRequired()
                .HasDefaultValue(false);

            builder.Property(p => p.IsDeductible)
                .HasDefaultValue(false)
                .IsRequired();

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

            builder.HasMany(p => p.Items)
                .WithOne()
                .OnDelete(DeleteBehavior.Restrict);

            builder.Navigation(p => p.Refunds).AutoInclude();
        }
    }
}
