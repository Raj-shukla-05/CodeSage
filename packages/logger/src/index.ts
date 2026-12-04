import pino, { type Logger } from 'pino';

export type { Logger };

/**
 * Structured JSON logs (one object per line) for the web app and the worker.
 * In local development outside Next.js (the worker), logs are pretty-printed.
 * Set LOG_LEVEL=debug for more detail.
 */
export function createLogger(service: string): Logger {
  const pretty = process.env.NODE_ENV !== 'production' && !process.env.NEXT_RUNTIME;
  return pino({
    name: service,
    level: process.env.LOG_LEVEL || 'info',
    base: { service },
    // Never log credentials or user code by accident.
    redact: { paths: ['*.password', '*.token', '*.apiKey', '*.code', '*.originalCode'], censor: '[redacted]' },
    ...(pretty
      ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname,service' } } }
      : {}),
  });
}
