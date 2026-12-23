import { Router } from 'express';
import { requireUser } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  getMyOrderHandler,
  listMyOrdersHandler,
  updateProfileHandler,
} from '../controllers/account.controller.js';
import { idParams, profileBody } from './validators.js';

const router = Router();

router.use(requireUser);
router.get('/orders', listMyOrdersHandler);
router.get('/orders/:id', validate(idParams, 'params'), getMyOrderHandler);
router.put('/profile', validate(profileBody), updateProfileHandler);

export default router;
