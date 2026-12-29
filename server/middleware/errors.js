import { ZodError } from 'zod';
import multer from 'multer';
import { logger } from './logger.js';

export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export function notFound(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'العنصر المطلوب غير موجود' } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    const first = err.issues?.[0];
    const message = first ? `${first.path.join('.') || 'الحقل'}: ${first.message}` : 'بيانات غير صالحة';
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });
  }

  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }

  if (err instanceof multer.MulterError) {
    const code = err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR';
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? err.field === 'video'
          ? 'حجم الفيديو يتجاوز الحد المسموح (100 ميجابايت)'
          : 'حجم الصورة يتجاوز الحد المسموح (20 ميجابايت)'
        : 'تعذر رفع الصورة';
    return res.status(400).json({ error: { code, message } });
  }

  if (err?.name === 'ForbiddenError' || err?.code === 'EBADCSRFTOKEN' || err?.code === 'CSRF_INVALID') {
    return res.status(403).json({ error: { code: 'CSRF_INVALID', message: 'انتهت صلاحية الصفحة، حدّثي الصفحة وحاولي مرة أخرى' } });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'حجم الطلب كبير جداً' } });
  }

  if (err instanceof SyntaxError && err?.status === 400 && 'body' in err) {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'صيغة البيانات غير صحيحة' } });
  }

  logger.error({ err, method: req.method, url: req.originalUrl }, 'unhandled error');
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'حدث خطأ غير متوقع، حاولي مرة أخرى' } });
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
