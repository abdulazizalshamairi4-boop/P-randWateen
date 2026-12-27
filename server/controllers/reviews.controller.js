import { asyncHandler } from '../middleware/errors.js';
import { addProductReview, getProductReviews } from '../services/reviews.service.js';

export const listReviewsHandler = asyncHandler(async (req, res) => {
  const { slug } = req.validatedParams;
  res.json(await getProductReviews(slug, req.userId || null));
});

export const createReviewHandler = asyncHandler(async (req, res) => {
  const { slug } = req.validatedParams;
  const result = await addProductReview(slug, req.userId, req.validatedBody);
  res.status(201).json(result);
});
