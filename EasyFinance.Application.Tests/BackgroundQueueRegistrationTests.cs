using System;
using System.Collections.Generic;
using System.Threading.Channels;
using EasyFinance.Application;
using EasyFinance.Application.BackgroundServices;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.DTOs.BackgroundService.Notification;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace EasyFinance.Application.Tests
{
    public class BackgroundQueueRegistrationTests
    {
        [Fact]
        public void AddApplicationServices_ShouldRegisterBoundedNotificationQueue()
        {
            using var provider = BuildProvider();
            var channel = provider.GetRequiredService<Channel<NotificationRequest>>();

            for (var index = 0; index < 1000; index++)
                channel.Writer.TryWrite(new NotificationRequest { NotificationId = Guid.NewGuid() }).Should().BeTrue();

            channel.Writer.TryWrite(new NotificationRequest { NotificationId = Guid.NewGuid() }).Should().BeFalse();
            channel.Reader.Count.Should().Be(1000);
        }

        [Fact]
        public void AddApplicationServices_ShouldRegisterBoundedEmailQueue()
        {
            using var provider = BuildProvider();
            var channel = provider.GetRequiredService<Channel<EmailRequest>>();

            for (var index = 0; index < 500; index++)
                channel.Writer.TryWrite(new EmailRequest("<p>Hi</p>", "Subject", "user@example.com")).Should().BeTrue();

            channel.Writer.TryWrite(new EmailRequest("<p>Hi</p>", "Subject", "user@example.com")).Should().BeFalse();
            channel.Reader.Count.Should().Be(500);
        }

        [Fact]
        public void AddApplicationServices_ShouldHonorConfiguredQueueCapacities()
        {
            using var provider = BuildProvider(options =>
            {
                options.NotificationCapacity = 2;
                options.EmailCapacity = 3;
            });
            var notificationChannel = provider.GetRequiredService<Channel<NotificationRequest>>();
            var emailChannel = provider.GetRequiredService<Channel<EmailRequest>>();

            notificationChannel.Writer.TryWrite(new NotificationRequest()).Should().BeTrue();
            notificationChannel.Writer.TryWrite(new NotificationRequest()).Should().BeTrue();
            notificationChannel.Writer.TryWrite(new NotificationRequest()).Should().BeFalse();

            emailChannel.Writer.TryWrite(new EmailRequest("<p>1</p>", "1", "user@example.com")).Should().BeTrue();
            emailChannel.Writer.TryWrite(new EmailRequest("<p>2</p>", "2", "user@example.com")).Should().BeTrue();
            emailChannel.Writer.TryWrite(new EmailRequest("<p>3</p>", "3", "user@example.com")).Should().BeTrue();
            emailChannel.Writer.TryWrite(new EmailRequest("<p>4</p>", "4", "user@example.com")).Should().BeFalse();
        }

        private static ServiceProvider BuildProvider(Action<BackgroundQueueOptions>? configure = null)
        {
            var services = new ServiceCollection();
            services.AddLogging();
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>())
                .Build();
            services.AddSingleton<IConfiguration>(configuration);
            services.AddApplicationServices("test-salt");
            if (configure is not null)
                services.Configure<BackgroundQueueOptions>(configure);
            return services.BuildServiceProvider();
        }
    }
}
