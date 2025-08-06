# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Development

- `npm run dev` - Start Vite development server for testing the plugin
- `npm run preview` - Preview the built application

### Build & Format

- `npm run build` - Compile TypeScript to JavaScript (outputs to `dist/`)
- `npm run format` - Format code with Prettier

### Publishing

- `npm run prepublishOnly` - Automatically runs build before publishing

## Architecture

This is a Vite plugin that forwards browser console logs to the server console. The entire implementation is in a single file: `vite-console-forward-plugin.ts`.

### Key Components

1. **Plugin Export**: `consoleForwardPlugin(options)` returns a Vite plugin configuration
2. **Virtual Module System**: Uses `virtual:console-forward` to inject client-side code
3. **Client-Side**: Patches console methods to buffer and forward logs via HTTP POST
4. **Server-Side**: Middleware handles `/api/debug/client-logs` endpoint to receive and log messages

### How It Works

1. Plugin injects a script tag into HTML that imports the virtual module
2. Virtual module patches browser console methods (`log`, `warn`, `error`, `info`, `debug`)
3. Logs are buffered (100ms delay, max 50 entries) and sent to server
4. Server middleware receives logs and outputs them using Vite's logger
5. **NEW**: When OTEL is enabled, logs are also exported as OpenTelemetry LogRecords

### Configuration Interface

```typescript
interface ConsoleForwardOptions {
  enabled?: boolean; // Default: true
  endpoint?: string; // Default: '/api/debug/client-logs'
  levels?: string[]; // Default: ['log', 'warn', 'error', 'info', 'debug']

  // OpenTelemetry configuration (optional)
  otel?: {
    enabled?: boolean;
    endpoint?: string; // Default: 'http://localhost:4318/v1/logs'
    auth?: {
      type?: 'none' | 'bearer' | 'api-key' | 'basic';
      token?: string; // For bearer auth
      apiKey?: string; // For API key auth
    };
    serviceName?: string; // Default: 'vite-app'
    serviceVersion?: string; // Default: '1.0.0'
    environment?: string; // Default: 'development'
    resourceAttributes?: Record<string, string | number | boolean>;
    batchingOptions?: {
      maxQueueSize?: number;
      scheduledDelayMillis?: number;
      exportTimeoutMillis?: number;
      maxExportBatchSize?: number;
    };
    headers?: Record<string, string>;
  };
}
```

## Testing

Manual testing only - use `index.html` with `npm run dev`. No automated test suite currently exists.

### Testing OpenTelemetry Integration

To test the OpenTelemetry integration:

1. Set `VITE_OTEL_AUTH_TOKEN` environment variable (if needed)
2. Use the `vite.config.otel.ts` configuration: `npm run dev -- --config vite.config.otel.ts`
3. Check the browser console for initialization message
4. Verify logs appear in your OTEL backend dashboard

## Important Notes

- Supports Vite 6+ (peer dependency)
- Uses ES modules (`"type": "module"` in package.json)
- TypeScript strict mode enabled
- Automatic HTML injection with duplicate prevention
- Graceful error handling to prevent breaking client applications
- Implements smart buffering to minimize network requests
