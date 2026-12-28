import {
  findProductBySlug,
  findRelatedProducts,
  listProducts,
  listPublicFacets,
} from '../repositories/products.repo.js';
import { AppError, asyncHandler } from '../middleware/errors.js';

export const listProductsHandler = asyncHandler(async (req, res) => {
  const q = req.validatedQuery;
  const ids = q.ids
    ? [...new Set(q.ids.split(',').map((s) => Number.parseInt(s, 10)).filter((n) => Number.isSafeInteger(n) && n > 0))]
    : undefined;
  const result = await listProducts({
    category: q.category,
    size: q.size,
    q: q.q,
    sort: q.sort,
    featured: q.featured === '1' || q.featured === 'true',
    offers: q.offers === '1' || q.offers === 'true',
    ids,
    page: q.page,
  });
  res.json(result);
});

export const getProductHandler = asyncHandler(async (req, res) => {
  const { slug } = req.validatedParams;
  const product = await findProductBySlug(slug);
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود أو غير متاح حالياً');
  const related = await findRelatedProducts(product, 4);
  res.json({ product, related });
});

export const getFacetsHandler = asyncHandler(async (req, res) => {
  res.json(await listPublicFacets());
});
