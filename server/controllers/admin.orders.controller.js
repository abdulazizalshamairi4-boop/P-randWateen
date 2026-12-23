import { AppError, asyncHandler } from '../middleware/errors.js';
import { intQueryParam } from '../middleware/validate.js';
import { addAuditLog } from '../repositories/admins.repo.js';
import { countActiveProducts, listLowStock } from '../repositories/products.repo.js';
import { exportOrdersCsv, updateOrderStatus } from '../services/orders.service.js';
import { findOrderById, getStats, listOrders } from '../repositories/orders.repo.js';
import { getAdminSettings, updateSettings } from '../services/settings.service.js';

function logAdmin(req, action, detail) {
  addAuditLog({ action, detail: `${detail} by=${req.admin?.username || 'admin'}`, ip: req.ip });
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
  res.json(listOrders(buildOrderFilters(req.validatedQuery)));
});

export const updateOrderStatusHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const { status } = req.validatedBody;
  const order = updateOrderStatus(id, status, {
    username: req.admin?.username,
    ip: req.ip,
  });
  res.json({ order });
});

export const exportOrdersCsvHandler = asyncHandler(async (req, res) => {
  const filters = buildOrderFilters(req.validatedQuery);
  const csv = exportOrdersCsv({
    status: filters.status,
    q: filters.q,
    from: filters.from,
    to: filters.to,
  });
  const date = new Date().toISOString().slice(0, 10);
  logAdmin(req, 'orders_exported', `filters=${JSON.stringify(filters)}`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="wateen-orders-${date}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(csv);
});

export const statsHandler = asyncHandler(async (req, res) => {
  const settings = getAdminSettings();
  res.json({
    ...getStats(),
    activeProducts: countActiveProducts(),
    lowStock: listLowStock(3),
    lowStockThreshold: 3,
    currency: settings.currency,
  });
});

export const getOrderHandler = asyncHandler(async (req, res) => {
  const id = intQueryParam(req.params.id);
  const order = findOrderById(id);
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
  res.json({ order });
});

export const getSettingsHandler = asyncHandler(async (req, res) => {
  res.json({ settings: getAdminSettings() });
});

export const putSettingsHandler = asyncHandler(async (req, res) => {
  const data = req.validatedBody;
  const settings = updateSettings(data);
  logAdmin(req, 'settings_updated', `keys=${Object.keys(data).join(',')}`);
  res.json({ settings });
});
