import { getAllSettings, setSettings } from '../repositories/settings.repo.js';
import { getStoryProduct } from '../repositories/products.repo.js';

export function getPublicSettings() {
  const s = getAllSettings();
  const storyProduct = getStoryProduct();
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

export function getAdminSettings() {
  return getAllSettings();
}

export function updateSettings(entries) {
  return setSettings(entries);
}
