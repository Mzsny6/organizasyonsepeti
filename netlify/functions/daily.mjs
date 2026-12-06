// Her gün çalışır: dopingi biten ilanlar önbellekteki sayfalardan da düşsün diye CDN'i temizler,
// Pro süresi biten firmaların ücretsiz plan sınırını aşan ilanlarını yayından kaldırır, bir yıldan eski
// teklif taleplerini siler, ziyaret istatistiklerini günlük özetlere toplar.
import { compactAnalytics } from "../lib/analytics.mjs";
import { purgeSite } from "../lib/cache.mjs";
import { getContent } from "../lib/content.mjs";
import { enforceExpiredPro, migrateLegacyPackages } from "../lib/pro.mjs";
import { purgeOldRequests } from "../lib/requests.mjs";

export default async () => {
  await migrateLegacyPackages();
  await enforceExpiredPro(await getContent());
  await purgeSite();
  await purgeOldRequests();
  await compactAnalytics();
};

export const config = { schedule: "@daily" };
