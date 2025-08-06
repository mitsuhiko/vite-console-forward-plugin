import { defineConfig, loadEnv } from "vite";
import { consoleForwardPlugin } from "./vite-console-forward-plugin-otel";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  
  return {
  plugins: [
    consoleForwardPlugin({
      enabled: true,
      levels: ["log", "warn", "error", "info", "debug"],
      otel: {
        enabled: true,
        endpoint: "/otel-proxy/v1/logs",
        auth: {
          type: "bearer",
          token: env.VITE_OTEL_AUTH_TOKEN,
        },
        serviceName: "vite-console-forward-test",
        serviceVersion: "1.0.0",
        environment: "development",
        resourceAttributes: {
          "deployment.environment": "development",
          "service.namespace": "frontend",
          team: "platform",
        },
        batchingOptions: {
          maxQueueSize: 2048,
          scheduledDelayMillis: 500,
          exportTimeoutMillis: 30000,
          maxExportBatchSize: 512,
        },
      },
    }),
  ],
  server: {
    port: 5174,
    proxy: {
      "/otel-proxy": {
        target: env.VITE_OTEL_ENDPOINT,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/otel-proxy/, ""),
        secure: false,
      },
    },
  },
  };
});
