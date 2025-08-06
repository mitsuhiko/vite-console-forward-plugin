import { defineConfig } from "vite";
import { consoleForwardPlugin } from "./vite-console-forward-plugin";

// Example configurations for various OpenTelemetry backends

// === LOGFIRE ===
export const logfireConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint: "https://logfire.pydantic.dev/v1/logs",
        auth: {
          type: "bearer",
          token: process.env.VITE_LOGFIRE_API_KEY!,
        },
        serviceName: "my-app",
      },
    }),
  ],
});

// === JAEGER (with OTLP support) ===
export const jaegerConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint: "http://localhost:4318/v1/logs", // Jaeger OTLP HTTP endpoint
        auth: { type: "none" }, // Jaeger typically doesn't require auth in dev
        serviceName: "my-app",
      },
    }),
  ],
});

// === GRAFANA CLOUD ===
export const grafanaCloudConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint:
          "https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs",
        auth: {
          type: "basic",
          username: process.env.GRAFANA_INSTANCE_ID!, // Your Grafana instance ID
          password: process.env.GRAFANA_API_KEY!, // Your Grafana Cloud API key
        },
        serviceName: "my-app",
      },
    }),
  ],
});

// === NEW RELIC ===
export const newRelicConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint: "https://otlp.nr-data.net:4318/v1/logs",
        auth: {
          type: "api-key",
          apiKey: process.env.NEW_RELIC_LICENSE_KEY!,
          apiKeyHeader: "Api-Key", // New Relic uses "Api-Key" header
        },
        serviceName: "my-app",
      },
    }),
  ],
});

// === DATADOG ===
export const datadogConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint: "https://http-intake.logs.datadoghq.com/v1/input",
        headers: {
          "DD-API-KEY": process.env.DATADOG_API_KEY!,
        },
        serviceName: "my-app",
      },
    }),
  ],
});

// === HONEYCOMB ===
export const honeycombConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint: "https://api.honeycomb.io/v1/logs",
        auth: {
          type: "api-key",
          apiKey: process.env.HONEYCOMB_API_KEY!,
          apiKeyHeader: "X-Honeycomb-Team",
        },
        serviceName: "my-app",
      },
    }),
  ],
});

// === ELASTIC APM / OBSERVABILITY ===
export const elasticConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint:
          "https://your-deployment.apm.region.azure.elastic-cloud.com:443/v1/logs",
        auth: {
          type: "bearer",
          token: process.env.ELASTIC_APM_SECRET_TOKEN!,
        },
        serviceName: "my-app",
      },
    }),
  ],
});

// === OPENTELEMETRY COLLECTOR (local development) ===
export const otelCollectorConfig = defineConfig({
  plugins: [
    consoleForwardPlugin({
      otel: {
        enabled: true,
        endpoint: "http://localhost:4318/v1/logs", // Standard OTLP HTTP port
        auth: { type: "none" }, // Usually no auth for local collector
        serviceName: "my-app",
        environment: "development",
      },
    }),
  ],
});

// Default export uses the OTEL Collector config
export default otelCollectorConfig;
