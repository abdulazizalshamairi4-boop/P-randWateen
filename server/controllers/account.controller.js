import { AppError, asyncHandler } from '../middleware/errors.js';
import { intQueryParam } from '../middleware/validate.js';
import { findOrderForUser, listOrdersByUser } from '../repositories/orders.repo.js';
import { changeUserProfile } from '../services/auth.service.js';

export const listMyOrdersHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listOrdersByUser(req.userId) });
});

export const getMyOrderHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const order = await findOrderForUser(id, req.userId);
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
  res.json({ order });
});

export const updateProfileHandler = asyncHandler(async (req, res) => {
  const user = await changeUserProfile(req.userId, req.validatedBody);
  res.json({ user });
});
