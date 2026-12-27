import { quoteItems } from '../services/catalog.service.js';
import { createOrder } from '../services/orders.service.js';
import { asyncHandler } from '../middleware/errors.js';

export const quoteHandler = asyncHandler(async (req, res) => {
  const { items } = req.validatedBody;
  res.json(await quoteItems(items));
});

export const createOrderHandler = asyncHandler(async (req, res) => {
  const result = await createOrder(req.validatedBody, req.userId || null);
  res.status(201).json({
    orderNo: result.orderNo,
    total: result.total,
    currency: result.currency,
    whatsappUrl: result.whatsappUrl,
  });
});
