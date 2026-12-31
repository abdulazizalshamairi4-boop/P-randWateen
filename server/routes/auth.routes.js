import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { loginLimiter } from '../middleware/security.js';
import {
  loginHandler,
  logoutHandler,
  meHandler,
  registerHandler,
  resetPasswordHandler,
} from '../controllers/auth.controller.js';
import { loginBody, registerBody, resetPasswordBody } from './validators.js';

const router = Router();

router.get('/me', meHandler);
router.post('/register', loginLimiter, validate(registerBody), registerHandler);
router.post('/login', loginLimiter, validate(loginBody), loginHandler);
router.post('/reset-password', loginLimiter, validate(resetPasswordBody), resetPasswordHandler);
router.post('/logout', logoutHandler);

export default router;
