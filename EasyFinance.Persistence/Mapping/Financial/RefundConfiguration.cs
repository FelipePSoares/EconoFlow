using EasyFinance.Domain.Financial;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EasyFinance.Persistence.Mapping.Financial
{
    public class RefundConfiguration : BaseEntityConfiguration<Refund>
    {
        public override void ConfigureEntity(EntityTypeBuilder<Refund> builder)
        {
            builder.ToTable("Refunds");

            builder.HasQueryFilter(p => !p.IsDeleted);

            builder.Property(p => p.IsDeleted)
                .IsRequired()
                .HasDefaultValue(false);

            builder.Property(p => p.WasDeletedWithItem)
                .IsRequired()
                .HasDefaultValue(false);

            builder.Property(p => p.Name)
                .HasMaxLength(150)
                .IsRequired();

            builder.Property(p => p.Date).IsRequired();

            builder.Property(p => p.Amount)
                .HasPrecision(18, 2)
                .IsRequired();

            builder.Property(p => p.CreatorName)
                .HasMaxLength(513);

            builder.Property(p => p.ExpenseId).IsRequired();

            builder.HasOne(p => p.CreatedBy)
                .WithMany();

            builder.HasIndex(p => p.ExpenseId);
            builder.HasIndex(p => p.ExpenseItemId);

            builder.HasOne<ExpenseItem>()
                .WithMany(item => item.Refunds)
                .HasForeignKey(p => p.ExpenseItemId)
                .OnDelete(DeleteBehavior.Restrict);

            // Refund attachments are out of scope for v1.
            builder.Ignore(p => p.Attachments);
        }
    }
}
