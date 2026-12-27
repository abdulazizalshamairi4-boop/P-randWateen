import { getDb } from '../db/connection.js';

export const DEFAULT_SETTINGS = {
  whatsapp_number: '967770000000',
  currency: 'ر.ي',
  delivery_fee: '2000',
  hero_kicker: 'مجموعة العبايات الفاخرة',
  hero_title: 'حكايةُ قماشٍ تُروى بخطوة',
  hero_subtitle: 'عبايات جاهزة بمقاسات مدروسة وخامات منتقاة، تصل إليكِ حيث كنتِ.',
  announcement: 'توصيل لجميع المدن • الدفع عند الاستلام',
};

export async function getAllSettings() {
  const rows = await getDb().prepare('SELECT key, value FROM settings').all();
  const result = { ...DEFAULT_SETTINGS };
  for (const row of rows) result[row.key] = row.value;
  return result;
}

export async function setSettings(entries) {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  const tx = db.transaction(async (obj) => {
    for (const [key, value] of Object.entries(obj)) {
      if (!(key in DEFAULT_SETTINGS)) continue;
      await stmt.run(key, String(value));
    }
  });
  await tx(entries);
  return getAllSettings();
}
