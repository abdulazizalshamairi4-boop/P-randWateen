import { findProductIdBySlug } from '../repositories/products.repo.js';
import {
  createReview,
  findReviewByProductAndUser,
  getReviewSummary,
  listReviewsForProduct,
} from '../repositories/reviews.repo.js';
import { AppError } from '../middleware/errors.js';

function requireProduct(slug) {
  const product = findProductIdBySlug(slug);
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود أو غير متاح حالياً');
  return product;
}

export function getProductReviews(slug, userId = null) {
  const product = requireProduct(slug);
  const items = listReviewsForProduct(product.id);
  const summary = getReviewSummary(product.id);
  const mine = userId ? items.find((r) => r.userId === userId) || null : null;
  return { items, summary, myReview: mine };
}

export function addProductReview(slug, userId, { rating, body }) {
  const product = requireProduct(slug);
  if (findReviewByProductAndUser(product.id, userId)) {
    throw new AppError(409, 'ALREADY_REVIEWED', 'لقد قيّمت هذا المنتج من قبل، شكراً لك');
  }
  createReview({ productId: product.id, userId, rating, body: body?.trim() || '' });
  return getProductReviews(slug, userId);
}
