import { getAllSettings, setSettings } from '../repositories/settings.repo.js';
import { getStoryProduct } from '../repositories/products.repo.js';

export async function getPublicSettings() {
  const s = await getAllSettings();
  const storyProduct = await getStoryProduct();
  return {
    currency: s.currency,
    deliveryFee: Number.parseInt(s.delivery_fee, 10) || 0,
    heroKicker: s.hero_kicker,
    heroTitle: s.hero_title,
    heroSubtitle: s.hero_subtitle,
    announcement: s.announcement,
    whatsappNumber: s.whatsapp_number,
    storyProduct,
  };
}

export async function getAdminSettings() {
  return getAllSettings();
}

export async function updateSettings(entries) {
  return setSettings(entries);
}
