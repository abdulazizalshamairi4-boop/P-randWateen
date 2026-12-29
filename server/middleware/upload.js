import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import { env } from '../config/env.js';
import { deleteUploadedFile, saveUploadedFile } from '../repositories/uploads.repo.js';
import { deleteRemoteUpload } from '../services/media.service.js';
import { AppError } from './errors.js';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const IMAGE_MIME_ALIASES = new Map([
  ['image/jpg', 'image/jpeg'],
  ['image/pjpeg', 'image/jpeg'],
]);
// Fallback limits when Rapidfile direct uploads are not configured.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGES_PER_UPLOAD = 8;

function hasAllowedExtension(filename, extensions) {
  const lowerName = String(filename || '').toLowerCase();
  return extensions.some((extension) => lowerName.endsWith(extension));
}

function imageUploadAllowed(file) {
  const mime = String(file.mimetype || '').toLowerCase();
  return ALLOWED_MIME.has(IMAGE_MIME_ALIASES.get(mime) || mime)
    || hasAllowedExtension(file.originalname, ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.heic', '.heif']);
}

function videoUploadAllowed(file) {
  return ALLOWED_VIDEO_MIME.has(String(file.mimetype || '').toLowerCase())
    || hasAllowedExtension(file.originalname, ['.mp4', '.webm', '.mov']);
}

export const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: MAX_IMAGES_PER_UPLOAD,
    fields: 5,
  },
  fileFilter(req, file, cb) {
    if (!imageUploadAllowed(file)) {
      return cb(new AppError(400, 'INVALID_FILE_TYPE', 'الصور المسموحة: JPEG/JPG أو PNG أو WebP أو AVIF أو HEIC/HEIF'));
    }
    return cb(null, true);
  },
}).array('images', MAX_IMAGES_PER_UPLOAD);

export const uploadCover = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 2 },
  fileFilter(req, file, cb) {
    if (!imageUploadAllowed(file)) {
      return cb(new AppError(400, 'INVALID_FILE_TYPE', 'الصور المسموحة: JPEG/JPG أو PNG أو WebP أو AVIF أو HEIC/HEIF'));
    }
    return cb(null, true);
  },
}).single('cover');

// Server-side fallback: accepts one image or video and forwards it to Rapidfile.
export const uploadForwardFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1, fields: 5 },
}).single('file');

export const uploadProductVideo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1, fields: 1 },
  fileFilter(req, file, cb) {
    if (!videoUploadAllowed(file)) {
      return cb(new AppError(400, 'INVALID_FILE_TYPE', 'الفيديوهات المسموحة: MP4 أو WebM أو MOV'));
    }
    return cb(null, true);
  },
}).single('video');

/**
 * Checks the real file content, re-encodes it to WebP and saves it permanently in the database.
 */
export async function processAndSaveImage(buffer) {
  const detected = await fileTypeFromBuffer(buffer);
  let metadata = null;
  try {
    metadata = await sharp(buffer, { limitInputPixels: 40_000_000, failOn: 'none' }).metadata();
  } catch {
    metadata = null;
  }
  const validType = detected?.mime && ALLOWED_MIME.has(detected.mime);
  const validHeif = metadata?.format === 'heif';
  if (!validType && !validHeif) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'محتوى الملف ليس صورة JPEG أو PNG أو WebP صالحة');
  }
  const filename = `${crypto.randomBytes(16).toString('hex')}.webp`;
  let outputBuffer;
  try {
    outputBuffer = await sharp(buffer, { limitInputPixels: 40_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 1400, height: 1800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new AppError(400, 'INVALID_IMAGE', 'تعذر قراءة الصورة، تأكدي أن الملف صورة سليمة');
  }
  await saveUploadedFile(filename, 'image/webp', outputBuffer);
  return `/uploads/${filename}`;
}

export async function saveProductVideo(buffer) {
  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || !ALLOWED_VIDEO_MIME.has(detected.mime)) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'محتوى الملف ليس فيديو MP4 أو WebM أو MOV صالحاً');
  }
  const extension = detected.mime === 'video/mp4' ? 'mp4' : detected.mime === 'video/quicktime' ? 'mov' : 'webm';
  const filename = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
  await saveUploadedFile(filename, detected.mime, buffer);
  return { path: `/uploads/${filename}`, mime: detected.mime };
}

export async function removeUploadedFile(publicPath) {
  if (!publicPath) return;
  if (typeof publicPath === 'string' && publicPath.startsWith('https://')) {
    await deleteRemoteUpload(publicPath);
    return;
  }
  if (!publicPath.startsWith('/uploads/')) return;
  const base = path.basename(publicPath);
  await deleteUploadedFile(base);
  const target = path.join(env.uploadsDir, base);
  try {
    await fs.unlink(target);
  } catch {
    /* file may not exist on disk */
  }
}
