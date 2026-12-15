using System;
using System.Threading.Channels;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.Features.CallbackService;
using EasyFinance.Application.Features.UserService;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Server.Config;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace EasyFinance.Server.Tests.Config
{
    public class EmailSenderTests
    {
        [Fact]
        public async Task SendEmailAsync_WhenEmailQueueIsFull_ShouldWaitUntilSpaceIsAvailable()
        {
            var channel = Channel.CreateBounded<EmailRequest>(1);
            await channel.Writer.WriteAsync(new EmailRequest("<p>Existing</p>", "Existing", "user@example.com"));
            var userStore = new Mock<IUserStore<User>>();
            var userManager = new Mock<UserManager<User>>(
                userStore.Object,
                null!,
                null!,
                null!,
                null!,
                null!,
                null!,
                null!,
                null!);
            var sender = new EmailSender(
                NullLogger<EmailSender>.Instance,
                channel,
                Mock.Of<ICallbackService>(),
                userManager.Object,
                Mock.Of<IUserService>());

            var sendTask = sender.SendEmailAsync("user@example.com", "Subject", "<p>Hello</p>");

            sendTask.IsCompleted.Should().BeFalse();
            channel.Reader.TryRead(out _).Should().BeTrue();
            await sendTask.WaitAsync(TimeSpan.FromSeconds(5));
            channel.Reader.Count.Should().Be(1);
        }
    }
}
