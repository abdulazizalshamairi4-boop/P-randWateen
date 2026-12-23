import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { orderLimiter, quoteLimiter } from '../middleware/security.js';
import { attachUser, requireUser } from '../middleware/auth.js';
import {
  getFacetsHandler,
  getProductHandler,
  listProductsHandler,
} from '../controllers/products.controller.js';
import {
  categoriesHandler,
  collectionsHandler,
  publicSettingsHandler,
  testimonialsHandler,
} from '../controllers/meta.controller.js';
import { createOrderHandler, quoteHandler } from '../controllers/orders.controller.js';
import { createReviewHandler, listReviewsHandler } from '../controllers/reviews.controller.js';
import { listProductsQuery, orderBody, quoteBody, reviewBody, slugParams } from './validators.js';

const router = Router();

router.get('/products', validate(listProductsQuery, 'query'), listProductsHandler);
router.get('/products/:slug/reviews', attachUser, validate(slugParams, 'params'), listReviewsHandler);
router.post(
  '/products/:slug/reviews',
  orderLimiter,
  requireUser,
  validate(slugParams, 'params'),
  validate(reviewBody),
  createReviewHandler,
);
router.get('/products/:slug', validate(slugParams, 'params'), getProductHandler);
router.get('/meta/facets', getFacetsHandler);

router.get('/categories', categoriesHandler);
router.get('/collections', collectionsHandler);
router.get('/testimonials', testimonialsHandler);
router.get('/settings/public', publicSettingsHandler);

router.post('/cart/quote', quoteLimiter, validate(quoteBody), quoteHandler);
router.post('/orders', orderLimiter, requireUser, validate(orderBody), createOrderHandler);

export default router;
