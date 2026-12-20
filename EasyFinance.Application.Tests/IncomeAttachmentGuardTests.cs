using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using EasyFinance.Application.Contracts.Persistence;
using EasyFinance.Application.DTOs.Financial;
using EasyFinance.Application.Features.AttachmentService;
using EasyFinance.Application.Features.IncomeService;
using EasyFinance.Common.Tests;
using EasyFinance.Common.Tests.Files;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Domain.Financial;
using EasyFinance.Domain.Shared;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    /// <summary>
    /// The income attachment routes belong to the paid-income contract as well: an unpaid
    /// invoice is only edited through the company invoice routes.
    /// </summary>
    [Collection("Sequential")]
    public class IncomeAttachmentGuardTests : CompanyTestBase
    {
        public IncomeAttachmentGuardTests()
        {
            PrepareInMemoryDatabase();
        }

        [Fact]
        public async Task UploadIncomeAttachment_OnUnpaidInvoice_ShouldReturnErrorAndNotStore()
        {
            using var scope = this.serviceProvider.CreateScope();
            var attachmentService = scope.ServiceProvider.GetRequiredService<IAttachmentService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m,
                SystemClock.TodayDate.AddDays(-2));
            var payload = AttachmentTestFiles.Pdf;

            await using var stream = new MemoryStream(payload);
            var response = await attachmentService.UploadIncomeAttachmentAsync(
                user: this.user1,
                projectId: this.project1.Id,
                incomeId: unpaidInvoice.Id,
                content: stream,
                fileName: "invoice.pdf",
                contentType: "application/pdf",
                size: payload.LongLength);

            response.Succeeded.Should().BeFalse();
            response.Messages.Should().Contain(message => message.Code == nameof(Income.IsPaid));
            unitOfWork.AttachmentRepository.NoTrackable()
                .Any(attachment => attachment.IncomeId == unpaidInvoice.Id)
                .Should().BeFalse();
        }

        [Fact]
        public async Task GetIncomeAttachment_OnUnpaidInvoice_ShouldReturnError()
        {
            using var scope = this.serviceProvider.CreateScope();
            var attachmentService = scope.ServiceProvider.GetRequiredService<IAttachmentService>();
            var (unpaidInvoice, attachment) = await SeedUnpaidInvoiceWithAttachmentAsync();

            var response = await attachmentService.GetIncomeAttachmentAsync(
                this.project1.Id,
                unpaidInvoice.Id,
                attachment.Id);

            response.Succeeded.Should().BeFalse();
            response.Messages.Should().Contain(message => message.Code == nameof(Income.IsPaid));
        }

        [Fact]
        public async Task DeleteIncomeAttachment_OnUnpaidInvoice_ShouldReturnErrorAndKeepTheAttachment()
        {
            using var scope = this.serviceProvider.CreateScope();
            var attachmentService = scope.ServiceProvider.GetRequiredService<IAttachmentService>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var (unpaidInvoice, attachment) = await SeedUnpaidInvoiceWithAttachmentAsync();

            var response = await attachmentService.DeleteIncomeAttachmentAsync(
                this.project1.Id,
                unpaidInvoice.Id,
                attachment.Id);

            response.Succeeded.Should().BeFalse();
            response.Messages.Should().Contain(message => message.Code == nameof(Income.IsPaid));
            unitOfWork.AttachmentRepository.NoTrackable()
                .Any(existing => existing.Id == attachment.Id)
                .Should().BeTrue();
            AttachmentStorage.Exists(TestAttachmentBucket, attachment.StorageKey).Should().BeTrue();
        }

        private async Task<(Income Invoice, Attachment Attachment)> SeedUnpaidInvoiceWithAttachmentAsync()
        {
            var unpaidInvoice = await SeedInvoiceAsync(this.project1.Id, "Unpaid invoice", 130m,
                SystemClock.TodayDate.AddDays(-2));
            var payload = AttachmentTestFiles.Pdf;
            var storageKey = $"{Guid.NewGuid():N}.pdf";
            await AttachmentStorage.PutObjectAsync(
                TestAttachmentBucket,
                storageKey,
                new MemoryStream(payload),
                payload.LongLength,
                "application/pdf");

            using var scope = this.serviceProvider.CreateScope();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
            var attachment = new Attachment(
                name: "invoice.pdf",
                contentType: "application/pdf",
                size: payload.LongLength,
                storageKey: storageKey,
                attachmentType: AttachmentType.General,
                incomeId: unpaidInvoice.Id,
                createdBy: this.user1);
            var saved = unitOfWork.AttachmentRepository.InsertOrUpdate(attachment);
            saved.Succeeded.Should().BeTrue();
            await unitOfWork.CommitAsync();

            return (unpaidInvoice, attachment);
        }
    }
}
