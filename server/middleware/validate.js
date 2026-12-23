import { AppError } from './errors.js';

/**
 * Validates req.body / req.query / req.params against a strict zod schema.
 * Unknown fields are rejected because every schema uses `.strict()`.
 */
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    let input = req[source];
    if (source === 'query' && input && typeof input === 'object') {
      const cleaned = {};
      for (const [key, value] of Object.entries(input)) {
        if (value !== '' && value !== undefined && value !== null) cleaned[key] = value;
      }
      input = cleaned;
    }
    const result = schema.safeParse(input);
    if (!result.success) {
      const issue = result.error.issues?.[0];
      const field = issue?.path?.join('.') || '';
      const message = issue?.message && issue.message !== 'Invalid input' ? issue.message : 'قيمة غير صالحة';
      return next(new AppError(400, 'VALIDATION_ERROR', field ? `${field}: ${message}` : message));
    }
    if (source === 'query') req.validatedQuery = result.data;
    else if (source === 'params') req.validatedParams = result.data;
    else req.validatedBody = result.data;
    return next();
  };
}

/** Parses a positive integer route param. */
export function intQueryParam(value, name = 'المعرّف') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `${name} غير صالح`);
  }
  return n;
}
