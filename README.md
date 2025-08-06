# vite-console-forward-plugin

A Vite plugin that forwards browser console logs to the Vite dev server console and optionally to any OpenTelemetry-compatible backend for better debugging experience during development and production monitoring.

## What it does

This plugin intercepts browser console logs (`console.log`, `console.warn`, `console.error`, etc.) and forwards them to your Vite dev server console and/or OpenTelemetry endpoints. This is particularly useful when:

- Debugging client-side JavaScript in environments where browser dev tools aren't easily accessible
- You want to see all application logs in one place (Claude Code)
- Working with mobile devices or embedded browsers
- Running automated tests and want console output in your CI logs
- (Optional): Export logs with OpenTelemetry-compliant metadata

<img src="log.png" alt="Screenshot" width=500>

## Installation

### Option 1: Just Copy the File (Zero Dependencies)

```bash
# Copy the plugin file directly - no npm install needed!
cp vite-console-forward-plugin.ts your-project/
```

Then import from your local file:
```typescript
import { consoleForwardPlugin } from './vite-console-forward-plugin';
```

### Option 2: NPM Install

```bash
# Basic installation (zero dependencies for console forwarding)
npm install vite-console-forward-plugin

# With OpenTelemetry support (optional dependencies)
npm install vite-console-forward-plugin
npm install @opentelemetry/api-logs @opentelemetry/sdk-logs @opentelemetry/exporter-logs-otlp-http @opentelemetry/resources @opentelemetry/semantic-conventions
```

## Feature Comparison

| Feature | Base Plugin (Copy/No Deps) | Full Plugin (NPM) |
|---------|----------------------------|-------------------|
| Forward console logs to dev server | ✅ | ✅ |
| Zero dependencies | ✅ | ✅ (OTEL is optional) |
| Can be copied as single file | ✅ | ❌ |
| OpenTelemetry export support | ❌ | ✅ (if deps installed) |
| Production monitoring | ❌ | ✅ |
| Multiple auth methods | ❌ | ✅ |

## Usage

### Basic Usage (Local Console Forwarding)

Add the plugin to your `vite.config.ts`:

```typescript
import { defineConfig } from "vite";
import { consoleForwardPlugin } from "vite-console-forward-plugin";

export default defineConfig({
  plugins: [
    consoleForwardPlugin({
      // Enable console forwarding (default: true in dev mode)
      enabled: true,

      // Custom API endpoint (default: '/api/debug/client-logs')
      endpoint: "/api/debug/client-logs",

      // Which console levels to forward (default: all)
      levels: ["log", "warn", "error", "info", "debug"],
    }),
  ],
});
```

### With OpenTelemetry Integration (Any OTLP Backend)

```typescript
import { defineConfig } from "vite";
import { consoleForwardPlugin } from "vite-console-forward-plugin/otel";

export default defineConfig({
  plugins: [
    consoleForwardPlugin({
      enabled: true,
      levels: ["log", "warn", "error", "info", "debug"],

      // OpenTelemetry configuration (works with any OTLP endpoint)
      otel: {
        enabled: true,
        endpoint: "http://localhost:4318/v1/logs", // Your OTLP endpoint
        auth: {
          type: "bearer",
          token: process.env.VITE_OTEL_AUTH_TOKEN!, // Your backend's auth token
        },
        serviceName: "my-app",
        serviceVersion: "1.0.0",
        environment: process.env.NODE_ENV,

        // Optional: custom resource attributes
        resourceAttributes: {
          "deployment.environment": process.env.NODE_ENV,
          "service.namespace": "frontend",
          team: "platform",
        },

        // Optional: batching configuration
        batchingOptions: {
          maxQueueSize: 2048,
          scheduledDelayMillis: 500,
          exportTimeoutMillis: 30000,
          maxExportBatchSize: 512,
        },
      },
    }),
  ],
});
```

## Configuration

The `consoleForwardPlugin` accepts an options object with the following properties:

### Basic Options

| Option     | Type       | Default                                     | Description                          |
| ---------- | ---------- | ------------------------------------------- | ------------------------------------ |
| `enabled`  | `boolean`  | `true`                                      | Whether to enable console forwarding |
| `endpoint` | `string`   | `"/api/debug/client-logs"`                  | API endpoint path for receiving logs |
| `levels`   | `string[]` | `["log", "warn", "error", "info", "debug"]` | Console levels to forward            |

### OpenTelemetry Options

| Option                    | Type      | Default                           | Description                                             |
| ------------------------- | --------- | --------------------------------- | ------------------------------------------------------- |
| `otel.enabled`            | `boolean` | `false`                           | Enable OpenTelemetry export                             |
| `otel.endpoint`           | `string`  | `"http://localhost:4318/v1/logs"` | OTLP HTTP endpoint                                      |
| `otel.auth.type`          | `string`  | `"none"`                          | Auth type: `"bearer"`, `"api-key"`, `"basic"`, `"none"` |
| `otel.auth.token`         | `string`  | -                                 | Bearer token (when type is `"bearer"`)                  |
| `otel.auth.apiKey`        | `string`  | -                                 | API key (when type is `"api-key"`)                      |
| `otel.serviceName`        | `string`  | `"vite-app"`                      | Service name for log identification                     |
| `otel.serviceVersion`     | `string`  | `"1.0.0"`                         | Service version                                         |
| `otel.environment`        | `string`  | `"development"`                   | Deployment environment                                  |
| `otel.resourceAttributes` | `object`  | `{}`                              | Additional OpenTelemetry resource attributes            |
| `otel.batchingOptions`    | `object`  | -                                 | Configure log batching behavior                         |
| `otel.headers`            | `object`  | `{}`                              | Additional HTTP headers                                 |

## Backend-Specific Examples

Check out `vite.config.otel-examples.ts` for complete configuration examples for:

- **Pydantic Logfire** - Bearer token authentication
- **Jaeger** - No authentication (typical for local dev)
- **Grafana Cloud** - Basic authentication with instance ID
- **New Relic** - API key authentication
- **Datadog** - Custom header authentication
- **Honeycomb** - API key with custom header
- **Elastic APM** - Bearer token authentication
- **OpenTelemetry Collector** - Standard OTLP configuration

## How it works

1. **Client-side**: The plugin injects code that patches browser console methods
2. **Buffering**: Console logs are buffered and sent in batches to reduce network overhead
3. **Dual forwarding**: Logs can be sent to both local dev server and OpenTelemetry simultaneously
4. **Server-side**: A middleware endpoint receives the logs and outputs them using Vite's logger
5. **OTLP export**: When enabled, logs are exported as OpenTelemetry LogRecords
6. **Formatting**: Logs maintain their original formatting and include stack traces for errors
7. **Error handling**: Network failures are handled gracefully without breaking your application

## Environment Variables

When using OpenTelemetry, you'll typically want to use environment variables for configuration:

```bash
# .env.local
VITE_OTEL_AUTH_TOKEN=your-auth-token-here
VITE_OTEL_ENDPOINT=http://localhost:4318/v1/logs
```

```bash
# .env.production
VITE_OTEL_AUTH_TOKEN=your-production-auth-token
VITE_OTEL_ENDPOINT=https://your-otel-backend.com/v1/logs
```

## Security Considerations

### API Key Management

- **Never commit API keys**: Always use environment variables
- **Client-side exposure**: API keys will be visible in the browser - use write-only tokens when possible
- **Environment separation**: Use different tokens for development, staging, and production

### Content Security Policy

When using OpenTelemetry endpoints, update your CSP to allow connections:

```html
<meta
  http-equiv="Content-Security-Policy"
  content="connect-src 'self' https://your-otel-endpoint.com;"
/>
```

## Performance Considerations

- **Bundle size**: OpenTelemetry dependencies add ~50-70KB gzipped, but are loaded dynamically only when OTEL is enabled
- **Batching**: Logs are batched to minimize network requests
- **Graceful degradation**: Failures in log export don't affect your application


## License

MIT
