import winston from "winston";

const logLevel = process.env.LOG_LEVEL || (process.env.NODE_ENV === "production" ? "info" : "debug");

const errorFields = (error: Error) => ({ ...error, stack: error.stack ?? error.message });

// JSON serializes an Error as {}.
const errorsInMetaAsPlainObjects = winston.format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (!(value instanceof Error)) continue;
    info[key] =
      value.cause instanceof Error
        ? { ...errorFields(value), cause: errorFields(value.cause) }
        : errorFields(value);
  }
  return info;
});

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DDTHH:mm:ss.SSSZ" }),
  winston.format.errors({ stack: true }),
  errorsInMetaAsPlainObjects(),
  process.env.NODE_ENV === "production"
    ? winston.format.json()
    : winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp, ...meta }) => {
          const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
          return `${timestamp} [${level}]: ${message}${metaStr}`;
        })
      )
);

export const logger = winston.createLogger({
  level: logLevel,
  format: logFormat,
  defaultMeta: { service: "osmforcities" },
  transports: [new winston.transports.Console()],
});

export function createLogger(context: string) {
  return logger.child({ context });
}
