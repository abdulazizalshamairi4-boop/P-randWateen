import { listCategories } from '../repositories/categories.repo.js';
import { listCollections } from '../repositories/collections.repo.js';
import { listVisibleTestimonials } from '../repositories/testimonials.repo.js';
import { getPublicSettings } from '../services/settings.service.js';
import { asyncHandler } from '../middleware/errors.js';

export const categoriesHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listCategories() });
});

export const collectionsHandler = asyncHandler(async (req, res) => {
  res.json({ items: await listCollections() });
});

export const testimonialsHandler = asyncHandler(async (req, res) => {
  const rows = await listVisibleTestimonials();
  const items = rows.map((t) => ({
    id: t.id,
    customerName: t.customer_name,
    body: t.body,
  }));
  res.json({ items });
});

export const publicSettingsHandler = asyncHandler(async (req, res) => {
  res.json(await getPublicSettings());
});
