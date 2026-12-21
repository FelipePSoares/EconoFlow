# API conventions

> **Summary:** HTTP, JSON, JSON Patch, error, route and correlation conventions plus the BaseController-to-AppResponse mapping pattern.
>
> **Read this when:** you add or change an endpoint, request/response shape, error mapping or controller.
>
> **Related:** [API reference](./api-reference.md), [Authentication](./authentication.md), [Endpoint requirements](../../requirements/_index.md).

## Conventions

- **Base URL**: `https://{host}/api/`
- **Authentication**: `Authorization: Bearer {accessToken}` on all protected routes.
- **Content-Type**: `application/json` for all request/response bodies; `multipart/form-data` for file uploads.
- **JSON Patch** (`PATCH`): Uses RFC 6902 JSON Patch documents. Enum values serialized as strings; flags enum as arrays.
- **Error responses**: Structured `AppResponse` body with per-field error messages and HTTP 400 status.
- **Route nesting**: Financial resources are nested under their project context: `api/Projects/{projectId}/…`
- **Authorization middleware**: Automatically applied to any route containing `{projectId}`.
- **Correlation ID**: Every response includes an `X-Correlation-ID` header.

## Controller pattern

Every controller inherits `BaseController`:

```csharp
// Maps AppResponse<T> to HTTP
protected IActionResult ValidateResponse<T>(AppResponse<T> response, HttpStatusCode successCode)
{
    if (response.Succeeded)
        return StatusCode((int)successCode, response.Data);

    return BadRequest(new {
        errors = response.Messages
            .GroupBy(m => m.Code)
            .ToDictionary(m => m.Key, m => m.Select(s => s.Description))
    });
}
```

A `201 Created` variant also calls `CreatedAtAction()` with a route-value dictionary. Controllers never contain business logic — they validate input, call one service method, and pass the `AppResponse` to `ValidateResponse`.
