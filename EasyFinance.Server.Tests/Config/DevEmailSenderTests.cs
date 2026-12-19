using System.Threading.Tasks;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Server.Config;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;

namespace EasyFinance.Server.Tests.Config
{
    public class DevEmailSenderTests
    {
        [Fact]
        public async Task SendAsync_WithQueuedEmail_ShouldLogAndReportSuccess()
        {
            var sender = new DevEmailSender(NullLogger<DevEmailSender>.Instance);

            var result = await sender.SendAsync(new EmailRequest("<p>Hi</p>", "Subject", "user@example.com"));

            result.Succeeded.Should().BeTrue();
        }
    }
}
