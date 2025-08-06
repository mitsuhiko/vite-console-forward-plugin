import { createLogger } from "vite";
import type { Plugin } from "vite";
import type { IncomingMessage } from "http";

interface LogEntry {
  level: string;
  message: string;
  timestamp: Date;
  url?: string;
  userAgent?: string;
  stacks?: string[];
  extra?: any;
  // Optional OTEL fields that can be added by the client
  traceId?: string;
  spanId?: string;
  attributes?: Record<string, any>;
}

interface ClientLogRequest {
  logs: LogEntry[];
}

export interface ConsoleForwardOptions {
  /**
   * Whether to enable console forwarding (default: true in dev mode)
   */
  enabled?: boolean;
  /**
   * API endpoint path (default: '/api/debug/client-logs')
   */
  endpoint?: string;
  /**
   * Console levels to forward (default: ['log', 'warn', 'error', 'info', 'debug'])
   */
  levels?: ("log" | "warn" | "error" | "info" | "debug")[];
  /**
   * OpenTelemetry configuration
   */
  otel?: {
    enabled?: boolean;
    endpoint?: string;
    headers?: Record<string, string>;
    serviceName?: string;
    serviceVersion?: string;
    environment?: string;
    resourceAttributes?: Record<string, string | number | boolean>;
    batchingOptions?: {
      maxQueueSize?: number;
      scheduledDelayMillis?: number;
      exportTimeoutMillis?: number;
      maxExportBatchSize?: number;
    };
    /**
     * Authentication configuration
     */
    auth?: {
      type?: "none" | "bearer" | "api-key" | "basic" | "custom";
      token?: string; // For bearer token
      apiKey?: string; // For API key auth
      apiKeyHeader?: string; // Header name for API key (default: 'X-API-Key')
      username?: string; // For basic auth
      password?: string; // For basic auth
    };
  };
}

const logger = createLogger("info", {
  prefix: "[browser]",
});

export function consoleForwardPlugin(
  options: ConsoleForwardOptions = {},
): Plugin {
  const {
    enabled = true,
    endpoint = "/api/debug/client-logs",
    levels = ["log", "warn", "error", "info", "debug"],
  } = options;

  const virtualModuleId = "virtual:console-forward";
  const resolvedVirtualModuleId = "\0" + virtualModuleId;

  return {
    name: "console-forward",

    resolveId(id) {
      if (id === virtualModuleId) {
        return resolvedVirtualModuleId;
      }
    },

    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (!enabled) {
          return html;
        }

        // Check if the virtual module is already imported
        if (html.includes("virtual:console-forward")) {
          return html;
        }

        // Inject the import script in the head section
        return html.replace(
          /<head[^>]*>/i,
          (match) =>
            `${match}\n    <script type="module">import "virtual:console-forward";</script>`,
        );
      },
    },

    load(id) {
      if (id === resolvedVirtualModuleId) {
        if (!enabled && !options.otel?.enabled) {
          return "export default {};";
        }

        // Create the console forwarding code
        return `
// Console forwarding module
const config = ${JSON.stringify({
          enabled,
          endpoint,
          levels,
          otel: options.otel,
        })};

// Debug: expose config and OTEL objects globally
window.__consoleForwardConfig = config;
window.otelLogger = null;
window.otelLoggerProvider = null;

const originalMethods = {
  log: console.log.bind(console),
  warn: console.warn.bind(console),
  error: console.error.bind(console),
  info: console.info.bind(console),
  debug: console.debug.bind(console),
};

const logBuffer = [];
let flushTimeout = null;
const FLUSH_DELAY = 100;
const MAX_BUFFER_SIZE = 50;

// OpenTelemetry imports and initialization
let otelLogger = null;
let otelLoggerProvider = null;

async function initializeOTEL() {
  if (!config.otel?.enabled) {
    return null;
  }
  
  try {
    // Dynamic imports to reduce bundle size when not used
    // These will fail if packages are not installed, which is OK
    const [
      apiLogsModule,
      resourcesModule,
      semanticModule,
      sdkLogsModule,
      exporterModule
    ] = await Promise.allSettled([
      import('@opentelemetry/api-logs'),
      import('@opentelemetry/resources'),
      import('@opentelemetry/semantic-conventions'),
      import('@opentelemetry/sdk-logs'),
      import('@opentelemetry/exporter-logs-otlp-http')
    ]);
    
    // Check if all imports succeeded
    if (apiLogsModule.status === 'rejected' ||
        resourcesModule.status === 'rejected' ||
        semanticModule.status === 'rejected' ||
        sdkLogsModule.status === 'rejected' ||
        exporterModule.status === 'rejected') {
      originalMethods.warn('[vite-console-forward] OTEL dependencies not found. Install @opentelemetry packages to enable OTEL support.');
      return null;
    }
    
    const { SeverityNumber } = apiLogsModule.value;
    const { Resource } = resourcesModule.value;
    const { SemanticResourceAttributes } = semanticModule.value;
    const { LoggerProvider, BatchLogRecordProcessor } = sdkLogsModule.value;
    const { OTLPLogExporter } = exporterModule.value;
    
    const resource = new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: config.otel.serviceName || 'vite-app',
      [SemanticResourceAttributes.SERVICE_VERSION]: config.otel.serviceVersion || '1.0.0',
      [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: config.otel.environment || 'development',
      ...config.otel.resourceAttributes
    });
    
    // Build headers based on auth type
    let headers = { ...config.otel.headers };
    if (config.otel.auth) {
      switch (config.otel.auth.type) {
        case 'bearer':
          if (config.otel.auth.token) {
            headers['Authorization'] = \`Bearer \${config.otel.auth.token}\`;
          }
          break;
        case 'api-key':
          if (config.otel.auth.apiKey) {
            const headerName = config.otel.auth.apiKeyHeader || 'X-API-Key';
            headers[headerName] = config.otel.auth.apiKey;
          }
          break;
        case 'basic':
          if (config.otel.auth.username && config.otel.auth.password) {
            const encoded = btoa(\`\${config.otel.auth.username}:\${config.otel.auth.password}\`);
            headers['Authorization'] = \`Basic \${encoded}\`;
          }
          break;
        // 'none' and 'custom' don't add headers automatically
      }
    }
    
    const otelLogExporter = new OTLPLogExporter({
      url: config.otel.endpoint || 'http://localhost:4318/v1/logs',
      headers
    });
    
    const loggerProvider = new LoggerProvider({
      resource,
    });
    
    const batchProcessor = new BatchLogRecordProcessor(otelLogExporter, config.otel.batchingOptions);
    loggerProvider.addLogRecordProcessor(batchProcessor);
    
    otelLoggerProvider = loggerProvider;
    otelLogger = loggerProvider.getLogger('console-forward');
    
    // Store SeverityNumber for later use
    window.__otelSeverityNumber = SeverityNumber;
    
    // Expose globally for debugging
    window.otelLogger = otelLogger;
    window.otelLoggerProvider = otelLoggerProvider;
    
    // Use original console to avoid infinite loop
    originalMethods.info('[vite-console-forward] OpenTelemetry logger initialized successfully');
    originalMethods.info('[vite-console-forward] Endpoint:', config.otel.endpoint);
    originalMethods.info('[vite-console-forward] Service:', config.otel.serviceName);
    return otelLogger;
  } catch (error) {
    originalMethods.error('[vite-console-forward] Failed to initialize OpenTelemetry:', error);
    return null;
  }
}

// Initialize OTEL on module load
let otelInitPromise = null;
if (config.otel?.enabled) {
  otelInitPromise = initializeOTEL();
}

// Console level to OTEL severity mapping
function getSeverityNumber(level) {
  const SeverityNumber = window.__otelSeverityNumber;
  if (!SeverityNumber) return 0;
  
  switch(level) {
    case 'debug': return SeverityNumber.DEBUG;
    case 'log': return SeverityNumber.INFO;
    case 'info': return SeverityNumber.INFO;
    case 'warn': return SeverityNumber.WARN;
    case 'error': return SeverityNumber.ERROR;
    default: return SeverityNumber.INFO;
  }
}

function getSeverityText(level) {
  switch(level) {
    case 'debug': return 'DEBUG';
    case 'log': return 'INFO';
    case 'info': return 'INFO';
    case 'warn': return 'WARN';
    case 'error': return 'ERROR';
    default: return 'INFO';
  }
}

function createLogEntry(level, args) {
  const stacks = [];
  const extra = [];
  
  const message = args.map((arg) => {
    if (arg === undefined) return "undefined";
    if (typeof arg === "string") return arg;
    if (arg instanceof Error || typeof arg.stack === "string") {
      let stringifiedError = arg.toString();
      if (arg.stack) {
        let stack = arg.stack.toString();
        if (stack.startsWith(stringifiedError)) {
          stack = stack.slice(stringifiedError.length).trimStart();
        }
        if (stack) {
          stacks.push(stack);
        }
      }
      return stringifiedError;
    }
    if (typeof arg === "object" && arg !== null) {
      try {
        extra.push(JSON.parse(JSON.stringify(arg)));
      } catch {
        extra.push(String(arg));
      }
      return "[extra#" + extra.length + "]";
    }
    return String(arg);
  }).join(" ");
  
  return {
    level,
    message,
    timestamp: new Date(),
    url: window.location.href,
    userAgent: navigator.userAgent,
    stacks,
    extra,
  };
}

async function sendLogs(logs) {
  try {
    await fetch("${endpoint}", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logs }),
    });
  } catch (error) {
    // Fail silently in production
  }
}

async function exportToOTEL(entry) {
  // Wait for initialization if still pending
  if (otelInitPromise && !otelLogger) {
    await otelInitPromise;
  }
  
  if (!otelLogger) {
    return;
  }
  
  try {
    const logRecord = {
      severityNumber: getSeverityNumber(entry.level),
      severityText: getSeverityText(entry.level),
      body: entry.message,
      attributes: {
        'browser.url': entry.url,
        'browser.user_agent': entry.userAgent,
        'console.level': entry.level,
        ...(entry.stacks?.length > 0 && { 'log.stacks': entry.stacks.join('\\n') }),
        ...(entry.extra?.length > 0 && { 'log.extra': JSON.stringify(entry.extra) }),
        ...entry.attributes
      },
      timestamp: entry.timestamp.getTime()
    };
    
    // Add trace context if available
    if (entry.traceId || entry.spanId) {
      logRecord.context = {
        traceId: entry.traceId,
        spanId: entry.spanId
      };
    }
    
    otelLogger.emit(logRecord);
  } catch (error) {
    // Only log initialization errors once
    if (!window.__otelErrorLogged) {
      console.error('[vite-console-forward] Failed to export log to OTEL:', error);
      window.__otelErrorLogged = true;
    }
  }
}

function flushLogs() {
  if (logBuffer.length === 0) return;
  const logsToSend = [...logBuffer];
  logBuffer.length = 0;
  sendLogs(logsToSend);
  if (flushTimeout) {
    clearTimeout(flushTimeout);
    flushTimeout = null;
  }
}

function addToBuffer(entry) {
  // Local forwarding
  if (config.enabled) {
    logBuffer.push(entry);
    if (logBuffer.length >= MAX_BUFFER_SIZE) {
      flushLogs();
    } else if (!flushTimeout) {
      flushTimeout = setTimeout(flushLogs, FLUSH_DELAY);
    }
  }
  
  // OTEL forwarding
  if (config.otel?.enabled && otelLogger) {
    exportToOTEL(entry);
  }
}

// Patch console methods
${levels
  .map(
    (level) => `
console.${level} = function(...args) {
  originalMethods.${level}(...args);
  const entry = createLogEntry("${level}", args);
  addToBuffer(entry);
};`,
  )
  .join("")}

// Cleanup handlers
window.addEventListener("beforeunload", () => {
  flushLogs();
  // Force flush OTEL logs before page unload
  if (otelLoggerProvider && otelLoggerProvider.forceFlush) {
    otelLoggerProvider.forceFlush();
  }
});
setInterval(flushLogs, 10000);

export default { flushLogs };
        `;
      }
    },
    configureServer(server) {
      // Validate OTEL configuration on startup
      if (options.otel?.enabled && !options.otel.endpoint) {
        server.config.logger.info(
          "OTEL enabled without endpoint specified. Using default: http://localhost:4318/v1/logs",
        );
      }

      // Add API endpoint to handle forwarded console logs
      server.middlewares.use(endpoint, (req, res, next) => {
        const request = req as IncomingMessage & { method?: string };
        if (request.method !== "POST") {
          return next();
        }

        let body = "";
        request.setEncoding!("utf8");

        request.on("data", (chunk: string) => {
          body += chunk;
        });

        request.on("end", () => {
          try {
            const { logs }: ClientLogRequest = JSON.parse(body);

            // Forward each log to the Vite dev server console using Vite's logger
            logs.forEach((log) => {
              const location = log.url ? ` (${log.url})` : "";
              let message = `[${log.level}] ${log.message}${location}`;

              // Add stack traces if available
              if (log.stacks && log.stacks.length > 0) {
                message +=
                  "\n" +
                  log.stacks
                    .map((stack) =>
                      stack
                        .split("\n")
                        .map((line) => `    ${line}`)
                        .join("\n"),
                    )
                    .join("\n");
              }

              // Add extra data if available
              if (log.extra && log.extra.length > 0) {
                message +=
                  "\n    Extra data: " +
                  JSON.stringify(log.extra, null, 2)
                    .split("\n")
                    .map((line) => `    ${line}`)
                    .join("\n");
              }

              // Use Vite's logger for consistent formatting
              const logOptions = { timestamp: true };
              switch (log.level) {
                case "error":
                  const error =
                    log.stacks && log.stacks.length > 0
                      ? new Error(log.stacks.join("\n"))
                      : null;
                  logger.error(message, { ...logOptions, error });
                  break;
                case "warn":
                  logger.warn(message, logOptions);
                  break;
                case "info":
                  logger.info(message, logOptions);
                  break;
                case "debug":
                  logger.info(message, logOptions);
                  break;
                default:
                  logger.info(message, logOptions);
              }
            });

            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true }));
          } catch (error) {
            server.config.logger.error("Error processing client logs:", {
              timestamp: true,
              error: error as Error,
            });
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Invalid JSON" }));
          }
        });
      });
    },
  };
}
