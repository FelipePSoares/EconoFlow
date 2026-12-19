using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.Features.EmailService;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.Identity.UI.Services;

namespace EasyFinance.Server.Config
{
    public class DevEmailSender(ILogger<DevEmailSender> logger) : IEmailSender, ISmtpEmailSender
    {
        public Task SendEmailAsync(string email, string subject, string htmlMessage)
        {
            logger.LogInformation(
                "Development mode: skipping email send to {Email} with subject '{Subject}'",
                email, subject);

            return Task.CompletedTask;
        }

        public Task<AppResponse> SendAsync(EmailRequest email, CancellationToken cancellationToken = default)
        {
            logger.LogInformation(
                "Development mode: skipping email send to {Recipients} with subject '{Subject}'",
                string.Join(", ", email.To),
                email.Subject);

            return Task.FromResult(AppResponse.Success());
        }
    }
}
