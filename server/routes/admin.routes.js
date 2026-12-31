import { Router } from 'express';
import { requireAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter } from '../middleware/security.js';
import { uploadCover, uploadForwardFile, uploadImages, uploadProductVideo } from '../middleware/upload.js';
import { changePasswordHandler, meHandler, setRecoveryCodeHandler } from '../controllers/admin.auth.controller.js';
import {
  loginHandler,
  logoutHandler,
} from '../controllers/auth.controller.js';
import {
  createCategoryHandler,
  createCollectionHandler,
  createProductHandler,
  createTestimonialHandler,
  deleteCategoryHandler,
  deleteCollectionHandler,
  deleteProductHandler,
  deleteProductImageHandler,
  deleteProductVideoHandler,
  deleteReviewHandler,
  deleteTestimonialHandler,
  forwardUploadHandler,
  listCategoriesAdminHandler,
  signUploadHandler,
  listCollectionsAdminHandler,
  listProductsAdminHandler,
  listReviewsAdminHandler,
  listTestimonialsAdminHandler,
  updateCategoryHandler,
  updateCollectionHandler,
  updateProductHandler,
  updateTestimonialHandler,
  uploadCollectionCoverHandler,
  uploadProductImagesHandler,
  uploadProductVideoHandler,
} from '../controllers/admin.catalog.controller.js';
import {
  exportOrdersCsvHandler,
  getOrderHandler,
  getSettingsHandler,
  listOrdersHandler,
  putSettingsHandler,
  statsHandler,
  updateOrderStatusHandler,
} from '../controllers/admin.orders.controller.js';
import {
  adminOrdersQuery,
  categoryBody,
  collectionBody,
  idParams,
  imageParams,
  loginBody,
  orderStatusBody,
  passwordBody,
  productBody,
  recoveryCodeBody,
  settingsBody,
  testimonialBody,
  uploadSignBody,
} from './validators.js';

const router = Router();

// ---- Auth (public part) ----
router.post('/login', loginLimiter, validate(loginBody), loginHandler);
router.post('/logout', logoutHandler);

// ---- Everything below requires a full admin session ----
router.use(requireAdmin);

router.get('/me', ...meHandler);
router.post('/password', requireAdmin, validate(passwordBody), changePasswordHandler[1]);
router.post('/recovery-code', requireAdmin, validate(recoveryCodeBody), setRecoveryCodeHandler[1]);

router.get('/stats', statsHandler);

// Uploads (signed direct uploads to Rapidfile; falls back to local upload when not configured)
router.post('/uploads/sign', validate(uploadSignBody), signUploadHandler);
// Fallback when the browser cannot reach the storage host: the server forwards the file.
router.post('/uploads/forward', uploadForwardFile, forwardUploadHandler);

// Products
router.get('/products', listProductsAdminHandler);
router.post('/products', validate(productBody), createProductHandler);
router.put('/products/:id', validate(idParams, 'params'), validate(productBody), updateProductHandler);
router.delete('/products/:id', validate(idParams, 'params'), deleteProductHandler);
router.post(
  '/products/:id/images',
  validate(idParams, 'params'),
  uploadImages,
  uploadProductImagesHandler,
);
router.delete(
  '/products/:id/images/:imageId',
  validate(imageParams, 'params'),
  deleteProductImageHandler,
);
router.post(
  '/products/:id/video',
  validate(idParams, 'params'),
  uploadProductVideo,
  uploadProductVideoHandler,
);
router.delete('/products/:id/video', validate(idParams, 'params'), deleteProductVideoHandler);

// Categories
router.get('/categories', listCategoriesAdminHandler);
router.post('/categories', validate(categoryBody), createCategoryHandler);
router.put('/categories/:id', validate(idParams, 'params'), validate(categoryBody), updateCategoryHandler);
router.delete('/categories/:id', validate(idParams, 'params'), deleteCategoryHandler);

// Collections
router.get('/collections', listCollectionsAdminHandler);
router.post('/collections', validate(collectionBody), createCollectionHandler);
router.put('/collections/:id', validate(idParams, 'params'), validate(collectionBody), updateCollectionHandler);
router.delete('/collections/:id', validate(idParams, 'params'), deleteCollectionHandler);
router.post(
  '/collections/:id/cover',
  validate(idParams, 'params'),
  uploadCover,
  uploadCollectionCoverHandler,
);

// Testimonials
router.get('/testimonials', listTestimonialsAdminHandler);
router.post('/testimonials', validate(testimonialBody), createTestimonialHandler);
router.put('/testimonials/:id', validate(idParams, 'params'), validate(testimonialBody), updateTestimonialHandler);
router.delete('/testimonials/:id', validate(idParams, 'params'), deleteTestimonialHandler);

// Product reviews
router.get('/reviews', listReviewsAdminHandler);
router.delete('/reviews/:id', validate(idParams, 'params'), deleteReviewHandler);

// Orders
router.get('/orders', validate(adminOrdersQuery, 'query'), listOrdersHandler);
router.get('/orders/export.csv', validate(adminOrdersQuery, 'query'), exportOrdersCsvHandler);
router.get('/orders/:id', validate(idParams, 'params'), getOrderHandler);
router.patch(
  '/orders/:id/status',
  validate(idParams, 'params'),
  validate(orderStatusBody),
  updateOrderStatusHandler,
);

// Settings
router.get('/settings', getSettingsHandler);
router.put('/settings', validate(settingsBody), putSettingsHandler);

export default router;
