import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.isProd ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'password',
      'currentPassword',
      'newPassword',
      '*.password',
    ],
    censor: '[redacted]',
  },
  base: { service: 'wateen' },
});
