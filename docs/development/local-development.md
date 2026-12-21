# Local development

> **Summary:** The fastest Docker stack and the native backend, Angular and Expo startup commands.
>
> **Read this when:** you are bringing EconoFlow up locally for development or end-to-end testing.
>
> **Related:** [README.md](../../README.md), [CONTRIBUTING.md](../../.github/CONTRIBUTING.md), [Commands](./commands.md), [Docker](./docker.md), [Mobile setup](../../econoflow-mobile/setup.md).

## Recommended: the Compose stack

The root [README.md](../../README.md) documents the recommended setup: `docker-compose.dev.yml`
runs PostgreSQL, the application (API plus the pre-built Angular bundle) and MinIO. Use
`http://localhost:4200` for the app and `/api`, or `http://localhost:7003` for the API alone.
Copy `.env.example` to `.env` and supply the private NuGet feed credentials first.

That page also lists seeded users, the Cypress E2E commands, port overrides, data reset behaviour
and why the stack is served on one origin. The container details are in [Docker](./docker.md).

## Native development

```bash
# 1. Trust the .NET development certificate (once per machine)
dotnet dev-certs https

# 2. Start the backend (also serves the Angular app through the SPA proxy)
dotnet run --project ./EasyFinance.Server --urls https://localhost:7003/

# 3. Optional: start Angular independently for hot reload
cd easyfinance.client && npm start    # https://localhost:4200

# 4. Optional: start the mobile app
cd econoflow-mobile && npx expo start
```

For the mobile app's emulator, certificate and local-API details, follow
[econoflow-mobile/setup.md](../../econoflow-mobile/setup.md). For migrations see
[Commands](./commands.md#ef-core-migrations); for the host pipeline and required secrets see
[Hosting and request pipeline](../architecture/backend/hosting.md).
