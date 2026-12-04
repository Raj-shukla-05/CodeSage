import { createLogger } from '@codesage/logger';

/** Server-side logger for API routes (JSON lines; the worker pretty-prints in dev). */
export const log = createLogger('web');
