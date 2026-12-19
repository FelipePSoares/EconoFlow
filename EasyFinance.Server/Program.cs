using System.Net;
using EasyFinance.Application;
using EasyFinance.Application.BackgroundServices;
using EasyFinance.Application.BackgroundServices.AttachmentCleanup;
using EasyFinance.Application.BackgroundServices.NotifierBackgroundService;
using EasyFinance.Application.Features.AttachmentService;
using EasyFinance.Application.Features.Diagnostics;
using EasyFinance.Application.Features.EmailService;
using EasyFinance.Application.Features.ExpoPushTokenService;
using EasyFinance.Application.Features.FeatureRolloutService;
using EasyFinance.Application.Features.TurnstileService;
using EasyFinance.Application.Features.WebPushService;
using EasyFinance.Domain.AccessControl;
using EasyFinance.Persistence;
using EasyFinance.Persistence.DatabaseContext;
using EasyFinance.Server.Config;
using EasyFinance.Server.Extensions;
using EasyFinance.Server.HealthChecks;
using EasyFinance.Server.Middleware;
using EasyFinance.Server.Routing;
using FpsSoftware.Chassis;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.UI.Services;
using Microsoft.AspNetCore.Mvc.Authorization;
using Newtonsoft.Json.Converters;
using OpenTelemetry.Metrics;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

// Opt-in switch for the Development fixtures (see the Development branch below): the
// Cypress suite signs in as the fixture user, so a local PostgreSQL database needs them
// seeded. Read as a constant so the name cannot drift between the guard and this comment.
const string SeedDevelopmentDataVariable = "EconoFlow_SEED_DEVELOPMENT_DATA";
const string MetricsPortEnvironmentVariable = "EconoFlow_METRICS_PORT";
const int DefaultMetricsPort = 8081;

var metricsPort = int.TryParse(Environment.GetEnvironmentVariable(MetricsPortEnvironmentVariable), out var configuredMetricsPort)
    && configuredMetricsPort > 0
        ? configuredMetricsPort
        : DefaultMetricsPort;

builder.Services.AddHttpContextAccessor();
builder.Services.AddPersistenceServices(builder.Configuration, isDevelopment: builder.Environment.IsDevelopment());

// Every environment-supplied secret, resolved and validated up front on the same terms as
// SMTP further down: a misconfigured deployment must refuse to start, rather than start and
// fail in front of a user, or quietly use a published development value. Development keeps
// working defaults; nothing else does. AddRequiredSecrets then publishes the validated
// values to the environment and to the services that consume them.
var secrets = RequiredSecrets.ResolveAll(
    builder.Environment.IsDevelopment(),
    Environment.GetEnvironmentVariable,
    builder.Configuration);
builder.Services.AddRequiredSecrets(
    builder.Environment,
    secrets,
    Environment.SetEnvironmentVariable,
    Environment.GetEnvironmentVariable,
    builder.Configuration);

// The user-key salt comes from that resolution: the application layer cannot know whether
// it runs in Development, so it must never fall back to a literal of its own.
builder.Services.AddApplicationServices(secrets[RequiredSecrets.UserKeySaltName]
    ?? throw new InvalidOperationException(
        $"Invalid secret configuration: {RequiredSecrets.Find(RequiredSecrets.UserKeySaltName)!.DescribeFailure(null)}"));
builder.Services.AddOpenTelemetry()
    .WithMetrics(metrics => metrics
        .AddMeter(EconoFlowMetrics.MeterName)
        .AddRuntimeInstrumentation()
        .AddPrometheusExporter());

// Honour X-Forwarded-Proto/X-Forwarded-For from the upstream Traefik Ingress
// (TLS termination) so HSTS, UseHttpsRedirection, callback URLs and logging
// see the real scheme and client IP instead of a 307 loop back to the same URL.
builder.Services.AddForwardedHeadersServices(builder.Configuration);

// Register the S3/Minio health check (readiness probe dependency).
builder.Services.AddHealthChecks()
    .AddCheck<S3StorageHealthCheck>("s3_storage", tags: new[] { "storage", "s3" });

builder.Services.Configure<NotifierFallbackOptions>(builder.Configuration.GetSection(NotifierFallbackOptions.SectionName));
builder.Services.Configure<BackgroundQueueOptions>(builder.Configuration.GetSection(BackgroundQueueOptions.SectionName));
builder.Services.Configure<WebPushOptions>(builder.Configuration.GetSection(WebPushOptions.SectionName));
var expoPushSettings = builder.Configuration.GetSection(ExpoPushOptions.SectionName).Get<ExpoPushOptions>() ?? new ExpoPushOptions();
expoPushSettings.AccessToken = Environment.GetEnvironmentVariable("EconoFlow_EXPO_PUSH_ACCESS_TOKEN") ?? expoPushSettings.AccessToken;
builder.Services.Configure<ExpoPushOptions>(options =>
{
    options.AccessToken = expoPushSettings.AccessToken;
});
builder.Services.Configure<FeatureRolloutOptions>(builder.Configuration.GetSection(FeatureRolloutOptions.SectionName));
builder.Services.Configure<TemporaryAttachmentCleanupOptions>(builder.Configuration.GetSection(TemporaryAttachmentCleanupOptions.SectionName));

var attachmentStorageSettings = builder.Configuration.GetSection(AttachmentStorageOptions.SectionName).Get<AttachmentStorageOptions>() ?? new AttachmentStorageOptions();
attachmentStorageSettings.Endpoint = Environment.GetEnvironmentVariable("S3_ENDPOINT") ?? attachmentStorageSettings.Endpoint;
attachmentStorageSettings.AccessKey = Environment.GetEnvironmentVariable("S3_ACCESS_KEY") ?? attachmentStorageSettings.AccessKey;
attachmentStorageSettings.SecretKey = Environment.GetEnvironmentVariable("S3_SECRET_KEY") ?? attachmentStorageSettings.SecretKey;
attachmentStorageSettings.Bucket = Environment.GetEnvironmentVariable("S3_BUCKET") ?? attachmentStorageSettings.Bucket;
builder.Services.Configure<AttachmentStorageOptions>(options =>
{
    options.Endpoint = attachmentStorageSettings.Endpoint;
    options.AccessKey = attachmentStorageSettings.AccessKey;
    options.SecretKey = attachmentStorageSettings.SecretKey;
    options.Bucket = attachmentStorageSettings.Bucket;
    options.UseSsl = attachmentStorageSettings.UseSsl;
    options.Region = attachmentStorageSettings.Region;
});

var turnstileSettings = builder.Configuration.GetSection(TurnstileSettings.SectionName).Get<TurnstileSettings>() ?? new TurnstileSettings();
turnstileSettings.SecretKey = Environment.GetEnvironmentVariable("EconoFlow_TURNSTILE_SECRET_KEY") ?? turnstileSettings.SecretKey;
turnstileSettings.SiteKey = Environment.GetEnvironmentVariable("EconoFlow_TURNSTILE_SITE_KEY") ?? turnstileSettings.SiteKey;
builder.Services.Configure<TurnstileSettings>(options =>
{
    options.SecretKey = turnstileSettings.SecretKey;
    options.SiteKey = turnstileSettings.SiteKey;
});

builder.Services.AddAuthenticationServices(builder.Configuration, builder.Environment);

if (builder.Environment.IsDevelopment())
{
    // Notification e-mails go through the background queue in every environment. In
    // Development that queue must log instead of reaching an unconfigured SMTP server;
    // the same DevEmailSender serves transactional e-mails through ASP.NET Identity.
    builder.Services.AddSingleton<DevEmailSender>();
    builder.Services.AddSingleton<IEmailSender>(provider => provider.GetRequiredService<DevEmailSender>());
    builder.Services.AddSingleton<ISmtpEmailSender>(provider => provider.GetRequiredService<DevEmailSender>());
}
else
{
    builder.Services.AddTransient<IEmailSender, EmailSender>();
}

// Add services to the container.
builder.Services.AddControllers(config =>
{
    var policy = new AuthorizationPolicyBuilder()
                     .RequireAuthenticatedUser()
                     .Build();
    config.Filters.Add(new AuthorizeFilter(policy));
    config.SuppressAsyncSuffixInActionNames = false;
})
    .AddNewtonsoftJson(setup =>
    {
        setup.SerializerSettings.Converters.Add(new FlagsEnumArrayConverter());
        setup.SerializerSettings.Converters.Add(new StringEnumConverter());
    });

// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwagger();

// Outbound e-mail (SMTP). Every value can be overridden through an environment
// variable so a Kubernetes deployment only needs environment/Secret
// configuration: SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD,
// SMTP_SECURE_SOCKET, SMTP_FROM_ADDRESS, SMTP_FROM_NAME, SMTP_TIMEOUT_SECONDS
// (see SmtpSettings).
var smtpSettings = SmtpSettings.Resolve(builder.Configuration, Environment.GetEnvironmentVariable);
var smtpValidation = smtpSettings.Validate;
if (!builder.Environment.IsDevelopment() && smtpValidation.Failed)
    throw new InvalidOperationException($"Invalid SMTP configuration: {string.Join(" ", smtpValidation.Messages.Select(message => message.Description))}");

builder.Services.Configure<SmtpSettings>(options =>
{
    options.Host = smtpSettings.Host;
    options.Port = smtpSettings.Port;
    options.Username = smtpSettings.Username;
    options.Password = smtpSettings.Password;
    options.SecureSocket = smtpSettings.SecureSocket;
    options.FromAddress = smtpSettings.FromAddress;
    options.FromName = smtpSettings.FromName;
    options.TimeoutSeconds = smtpSettings.TimeoutSeconds;
});

builder.Host.UseSerilog((context, configuration) =>
    configuration.ReadFrom.Configuration(context.Configuration));

builder.Services.AddHsts(options =>
{
    options.Preload = true;
    options.IncludeSubDomains = true;
    options.MaxAge = TimeSpan.FromDays(365);
});

builder.Services.AddHttpsRedirection(options =>
{
    options.RedirectStatusCode = (int)HttpStatusCode.TemporaryRedirect;

    // 443 is right behind a TLS-terminating ingress, which is the only deployment this
    // matters for. A local run serves plain HTTP on one port, where redirecting to 443
    // answers every request with a 307 to a port nothing listens on - so the port is
    // configurable, and 0 disables the redirect outright (the middleware's documented
    // "no HTTPS endpoint here" value).
    options.HttpsPort = int.TryParse(builder.Configuration["HttpsRedirection:HttpsPort"], out var httpsPort)
        ? (httpsPort > 0 ? httpsPort : null)
        : 443;
});

// Keys are persisted in development too (#1116). They used to be created only outside
// Development, where the ring lives in the container's filesystem and dies with it - and the
// refresh token is a DataProtector token, so losing the keys invalidates every token a device
// stored: the app then answers 401 on refresh and signs the customer out. The dev stack
// re-creates the table with the same migrations, so nothing else has to change.
{
    var keys = builder.Services.AddDataProtection()
        .PersistKeysToDbContext<MyKeysContext>();

    if (OperatingSystem.IsWindows() && bool.TryParse(Environment.GetEnvironmentVariable("EconoFlow_KEY_ENCRYPT_ACTIVE"), out var result) && result)
        keys.ProtectKeysWithDpapi(false);
}

async Task EnsureSystemRolesAsync(IServiceProvider services)
{
    using var roleScope = services.CreateScope();
    var roleManager = roleScope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole<Guid>>>();

    if (!await roleManager.RoleExistsAsync(SystemRoles.BetaTester))
    {
        var createRoleResult = await roleManager.CreateAsync(new IdentityRole<Guid>(SystemRoles.BetaTester));
        if (!createRoleResult.Succeeded)
        {
            var roleCreationErrors = string.Join(", ", createRoleResult.Errors.Select(error => error.Description));
            throw new InvalidOperationException($"Failed to create required role '{SystemRoles.BetaTester}'. Errors: {roleCreationErrors}");
        }
    }
}

try
{
    var app = builder.Build();
    app.UseForwardedHeaders();
    // Log only real API traffic in the request-completion log, keeping health
    // probes, root, and static/Swagger noise silent (see RequestLoggingPathPolicy).
    app.UseSerilogRequestLogging(options =>
        options.GetLevel = RequestLoggingPathPolicy.GetLevel);
    app.UseCustomExceptionHandler();

    app.UseSafeHeaders();
    app.UseOpenTelemetryPrometheusScrapingEndpoint(context =>
        context.Request.Path == "/metrics"
        && context.Connection.LocalPort == metricsPort);

    if (app.Environment.IsDevelopment())
    {
        // A Development run can be pointed at a real database (EasyFinanceDB=Host=...),
        // which is how the Cypress suite is exercised against PostgreSQL. Two things
        // follow, and both used to be handled only for the in-memory store:
        //
        //   1. the schema has to exist before the roles below are queried - without
        //      this, start-up died on `relation "AspNetRoles" does not exist`;
        //   2. the fixtures below are skipped for a relational store, because they are
        //      development scaffolding (fixed users, projects and expenses) rather than
        //      application data.
        app.UseMigration();

        EnsureSystemRolesAsync(app.Services).GetAwaiter().GetResult();
        app.UseSwagger();
        app.UseSwaggerUI();

        // Seed fixtures against the in-memory store, as before.
        //
        // The fixtures are skipped for a real database unless explicitly requested, and
        // the request must be opt-in: they would duplicate rows over live data, or fail
        // outright on the identities they assume are absent. But skipping them by
        // default makes a local PostgreSQL database - the only production database there
        // is - impossible to use with the Cypress suite, which signs in as the seeded
        // test@test.com. EconoFlow_SEED_DEVELOPMENT_DATA=true makes that possible for a
        // throwaway local database; the flag can never make production seed, because
        // this branch is Development-only.
        var providerInfo = app.Services.GetRequiredService<DatabaseProviderInfo>();
        var seedingRequested = string.Equals(
            Environment.GetEnvironmentVariable(SeedDevelopmentDataVariable),
            "true",
            StringComparison.OrdinalIgnoreCase);

        if (DevelopmentTestDataSeeder.IsUnsafeFor(providerInfo) && !seedingRequested)
        {
            Log.Information(
                "Development seed data skipped: {Provider} is a real database. Set {Variable}=true "
                + "to seed a throwaway local database (for example, to run the Cypress suite).",
                providerInfo.Provider,
                SeedDevelopmentDataVariable);
        }
        else
        {
            // The fixtures report their own outcome: a business failure (a rejected fixture
            // password, a role that cannot be granted) comes back as an AppResponse rather than an
            // exception, exactly like any other service. Start-up must still fail loudly, because
            // a silently unseeded database leaves the end-to-end suite with no user to sign in as.
            var seedResult = DevelopmentTestDataSeeder.SeedAsync(app.Services).GetAwaiter().GetResult();

            if (!seedResult.Succeeded)
            {
                var errors = string.Join(", ", seedResult.Messages.Select(message => message.Description));
                throw new InvalidOperationException($"Failed to seed the development fixtures: {errors}");
            }

            Log.Information(
                "Development seed data written for {UserCount} user(s): {Users}",
                seedResult.Data?.Count() ?? 0,
                string.Join(", ", seedResult.Data?.Select(seededUser => seededUser.UserName) ?? []));
        }
    }
    else
    {
        app.UseHsts();
        app.UseSecurityPolicy(
            SecurityPolicyOptionsFactory.Create(app.Environment));
        app.UseMigration();
        EnsureSystemRolesAsync(app.Services).GetAwaiter().GetResult();
    }

    app.UseDefaultFiles();
    app.UseStaticFiles();

    // Kubernetes health probes reach the container over plain HTTP (TLS is terminated
    // upstream). Answer them with a real health result here so the HTTPS-redirect
    // middleware below cannot divert them to 307 -> a non-listening HTTPS port, which
    // would keep the container permanently un-Ready.
    app.MapWhen(
        ctx => HealthCheckPathPolicy.IsHealthProbePath(ctx.Request.Path)
               && !string.Equals(ctx.Request.Scheme, "https", StringComparison.OrdinalIgnoreCase),
        healthProbeApplication => healthProbeApplication.Run(
            ctx => HealthProbeResponseWriter.WriteHealthProbeAsync(ctx)));

    app.UseHttpsRedirection();

    app.UseAuthentication();
    app.UseCorrelationId();
    app.UseAuthorization();
    app.UseProjectAuthorization();

    app.UseLocationMiddleware();

    // Kubernete probes. Exposed under /api/health/* so the Angular dev-server
    // proxy (src/proxy.conf.js) and ingress rules that forward /api/* can
    // reach them.
    // liveness: the process is up and can respond to HTTP requests.
    // Predicate = _ => false means no dependency checks run; it returns Healthy
    // whenever the process can serve requests.
    app.MapHealthChecks(HealthCheckPathPolicy.LivePath, new HealthCheckOptions
    {
        Predicate = HealthCheckPathPolicy.LivenessPredicate,
    });

    // readiness: the application is ready to serve traffic only when all
    // its dependency checks (SQL Server, S3/Minio storage) pass.
    app.MapHealthChecks(HealthCheckPathPolicy.ReadyPath);

    app.MapControllers();

    // Client-side routes.
    //
    // The Angular build is prerendered: only the routes in src/prerender-routes.txt have a file
    // in wwwroot. A project, category or expense page is rendered from data at run time, so
    // UseStaticFiles() above has no file for it and it used to be a 404 - opening one directly,
    // or refreshing one, failed on anything that serves the built bundle. Registered after the
    // controllers and the health probes, so everything that owns a path has already answered it.
    app.UseSpaFallback();

    app.Run();
}
catch (Exception ex)
{
    Log.Fatal(ex, "The application fail during the start.");
}
finally
{
    Log.CloseAndFlush(); // Close and flush the log sinks.
}
