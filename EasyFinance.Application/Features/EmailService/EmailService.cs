using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading.Channels;
using System.Threading.Tasks;
using EasyFinance.Application.DTOs.BackgroundService.Email;
using EasyFinance.Application.Features.UserService;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Infrastructure.Extensions;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.UI.Services;

namespace EasyFinance.Application.Features.EmailService
{
    public class EmailService(
        IEmailSender emailSender,
        IUserService userService,
        UserManager<User> userManager,
        Channel<EmailRequest> channel) : IEmailService
    {
        private const string PublicBaseUrlEnvironmentVariable = "EconoFlow_PUBLIC_BASE_URL";
        private const string FallbackPublicBaseUrl = "https://www.econoflow.pt";

        private readonly IEmailSender emailSender = emailSender;
        private readonly IUserService userService = userService;
        private readonly UserManager<User> userManager = userManager;
        private readonly Channel<EmailRequest> channel = channel;

        public Task<AppResponse> SendEmailAsync(Guid userId, string toEmail, EmailTemplates template, CultureInfo cultureInfo, params (string token, string replaceWith)[] tokens)
            => this.SendEmailAsyncInternal(null, userId, toEmail, template, cultureInfo, tokens);

        public Task<AppResponse> SendEmailAsync(string toEmail, EmailTemplates template, CultureInfo cultureInfo, params (string token, string replaceWith)[] tokens)
            => this.SendEmailAsyncInternal(null, null, toEmail, template, cultureInfo, tokens);

        public Task<AppResponse> SendNotificationEmailAsync(Guid notificationId, Guid userId, string toEmail, EmailTemplates template, CultureInfo cultureInfo, params (string token, string replaceWith)[] tokens)
            => this.SendEmailAsyncInternal(notificationId, userId, toEmail, template, cultureInfo, tokens);

        private Task<AppResponse> SendEmailAsyncInternal(Guid? notificationId, Guid? userId, string toEmail, EmailTemplates template, CultureInfo cultureInfo, params (string token, string replaceWith)[] tokens)
        {
            return template switch
            {
                EmailTemplates.ResetPassword => CreateResetPasswordEmail(notificationId, userId, toEmail, template, tokens),
                EmailTemplates.ConfirmEmail => CreateConfirmationEmail(notificationId, userId, toEmail, template, tokens),
                _ => CreateEmail(notificationId, userId, toEmail, template, cultureInfo, tokens),
            };
        }

        private async Task<AppResponse> CreateEmail(Guid? notificationId, Guid? userId, string toEmail, EmailTemplates template, CultureInfo cultureInfo, (string token, string replaceWith)[] tokens)
        {
            var unsubscribeUrl = await BuildUnsubscribeUrlAsync(userId, toEmail);
            var allTokens = tokens
                .Concat([("unsubscribeUrl", unsubscribeUrl)])
                .ToArray();

            var bodyHtml = LoadHtmlTemplate(template, cultureInfo, allTokens);

            var subject = bodyHtml.GetHtmlTitle();

            if (notificationId.HasValue)
            {
                await this.channel.Writer.WriteAsync(new EmailRequest(bodyHtml, subject, toEmail)
                {
                    NotificationId = notificationId.Value
                });
                return AppResponse.Success();
            }

            await emailSender.SendEmailAsync(toEmail, subject, bodyHtml);
            return AppResponse.Success();
        }

        private async Task<AppResponse> CreateConfirmationEmail(Guid? notificationId, Guid? userId, string toEmail, EmailTemplates template, (string token, string replaceWith)[] tokens)
        {
            var culture = await GetUserCultureAsync(userId, toEmail);
            return await CreateEmail(notificationId, userId, toEmail, template, culture, tokens);
        }

        private async Task<AppResponse> CreateResetPasswordEmail(Guid? notificationId, Guid? userId, string toEmail, EmailTemplates template, (string token, string replaceWith)[] tokens)
        {
            var culture = await GetUserCultureAsync(userId, toEmail);
            return await CreateEmail(notificationId, userId, toEmail, template, culture, tokens);
        }

        private async Task<CultureInfo> GetUserCultureAsync(Guid? userId, string toEmail)
        {
            User? user = null;
            if (userId.HasValue && userId.Value != Guid.Empty)
                user = await userManager.FindByIdAsync(userId.Value.ToString());
            user ??= await userManager.FindByEmailAsync(toEmail);
            return user?.Culture ?? CultureInfo.InvariantCulture;
        }

        private static string LoadHtmlTemplate(EmailTemplates templateName, CultureInfo cultureInfo, (string token, string replaceWith)[] tokens)
        {
            var filePath = Path.Combine(AppContext.BaseDirectory, "EmailTemplates", cultureInfo.TwoLetterISOLanguageName, $"{templateName}.html");

            if (!System.IO.File.Exists(filePath))
                filePath = Path.Combine(AppContext.BaseDirectory, "EmailTemplates", "en", $"{templateName}.html");

            var htmlTemplate = System.IO.File.ReadAllText(filePath);

            htmlTemplate = htmlTemplate.ReplaceTokens(tokens);

            return htmlTemplate;
        }

        private async Task<string> BuildUnsubscribeUrlAsync(Guid? userId, string toEmail)
        {
            var baseUrl = (Environment.GetEnvironmentVariable(PublicBaseUrlEnvironmentVariable) ?? FallbackPublicBaseUrl).TrimEnd('/');
            var resolvedUserId = userId;

            if (!resolvedUserId.HasValue || resolvedUserId.Value == Guid.Empty)
            {
                var user = await this.userManager.FindByEmailAsync(toEmail);
                resolvedUserId = user?.Id;
            }

            if (!resolvedUserId.HasValue || resolvedUserId.Value == Guid.Empty)
                return "#";

            var signature = this.userService.GenerateUnsubscribeSignature(resolvedUserId.Value);
            return $"{baseUrl}/api/AccessControl/unsubscribe?userId={resolvedUserId.Value}&signature={Uri.EscapeDataString(signature)}";
        }
    }
}
