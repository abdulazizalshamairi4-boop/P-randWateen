import { AppError, asyncHandler } from '../middleware/errors.js';
import { intQueryParam } from '../middleware/validate.js';
import { addAuditLog } from '../repositories/admins.repo.js';
import { countActiveProducts, listLowStock } from '../repositories/products.repo.js';
import { exportOrdersCsv, updateOrderStatus } from '../services/orders.service.js';
import { findOrderById, getStats, listOrders } from '../repositories/orders.repo.js';
import { getAdminSettings, updateSettings } from '../services/settings.service.js';

async function logAdmin(req, action, detail) {
  await addAuditLog({ action, detail: `${detail} by=${req.admin?.username || 'admin'}`, ip: req.ip });
}

function buildOrderFilters(query) {
  return {
    status: query.status,
    q: query.q,
    from: query.from,
    to: query.to,
    page: query.page,
  };
}

export const listOrdersHandler = asyncHandler(async (req, res) => {
  res.json(await listOrders(buildOrderFilters(req.validatedQuery)));
});

export const updateOrderStatusHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const { status } = req.validatedBody;
  const order = await updateOrderStatus(id, status, {
    username: req.admin?.username,
    ip: req.ip,
  });
  res.json({ order });
});

export const exportOrdersCsvHandler = asyncHandler(async (req, res) => {
  const filters = buildOrderFilters(req.validatedQuery);
  const csv = await exportOrdersCsv({
    status: filters.status,
    q: filters.q,
    from: filters.from,
    to: filters.to,
  });
  const date = new Date().toISOString().slice(0, 10);
  await logAdmin(req, 'orders_exported', `filters=${JSON.stringify(filters)}`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="wateen-orders-${date}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(csv);
});

export const statsHandler = asyncHandler(async (req, res) => {
  const [settings, stats, activeProducts, lowStock] = await Promise.all([
    getAdminSettings(),
    getStats(),
    countActiveProducts(),
    listLowStock(3),
  ]);
  res.json({
    ...stats,
    activeProducts,
    lowStock,
    lowStockThreshold: 3,
    currency: settings.currency,
  });
});

export const getOrderHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const order = await findOrderById(id);
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
  res.json({ order });
});

export const getSettingsHandler = asyncHandler(async (req, res) => {
  res.json({ settings: await getAdminSettings() });
});

export const putSettingsHandler = asyncHandler(async (req, res) => {
  const data = req.validatedBody;
  const settings = await updateSettings(data);
  await logAdmin(req, 'settings_updated', `keys=${Object.keys(data).join(',')}`);
  res.json({ settings });
});
