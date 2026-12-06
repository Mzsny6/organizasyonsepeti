// Pro üyelik: firmaya özel, süreli. Süre üye kaydında (proUntil) tutulur ve ilanlara da yazılır.
import { enforceFreeLimit, getListing, listingStore, readIndex, syncListingsPro } from "./listings.mjs";
import { isProUntil, tierOf } from "./pricing.mjs";
import { getUser, listUsers, saveUser } from "./users.mjs";

const DAY_MS = 864e5;
const nowIso = () => new Date().toISOString();
const addDays = (fromIso, days) =>
  new Date(Math.max(Date.now(), Date.parse(fromIso || 0) || 0) + days * DAY_MS).toISOString();

export const isPro = (user, now = nowIso()) => isProUntil(user?.proUntil, now);

// Pro fiyat segmenti: firmanın ilanlarındaki en üst kademe (1 üst, 2 orta, 3 mikro). Henüz ilanı
// yoksa firmanın seçtiği segment kullanılır.
export async function segmentOf(content, userId, chosen) {
  const tiers = (await readIndex())
    .filter((x) => x.userId === userId && x.status !== "rejected")
    .map((x) => tierOf(content, x.category));
  if (tiers.length) return Math.min(...tiers);
  return [1, 2, 3].includes(Number(chosen)) ? Number(chosen) : 3;
}

// Pro süresi ekler (ödeme onayı, promosyon ya da yönetici hediyesi). Süre, bitmemişse sonuna eklenir.
// stack=false (kampanya döneminde ücretsiz alınan Pro): süre üst üste eklenmez, en fazla bugünden
// itibaren verilen gün kadar uzatılır; böylece ücretsiz siparişler tekrarlanarak yıllarca Pro biriktirilemez.
export async function grantPro(userOrId, days, { orderId, stack = true } = {}) {
  const user = typeof userOrId === "string" ? await getUser(userOrId) : userOrId;
  if (!user) return null;
  if (stack) user.proUntil = addDays(user.proUntil, days);
  else {
    const until = addDays("", days);
    if (!user.proUntil || user.proUntil < until) user.proUntil = until;
  }
  user.proSince ||= nowIso();
  if (!orderId || user.awaitingProOrder === orderId) user.awaitingProOrder = "";
  await saveUser(user);
  await syncListingsPro(user);
  return user;
}

// Yönetici: Pro süresini bugünden itibaren belirli gün sayısına ayarlar (0 = Pro'yu kaldırır).
export async function setProDays(user, days, content) {
  user.proUntil = days > 0 ? addDays("", days) : "";
  if (days > 0) user.proSince ||= nowIso();
  await saveUser(user);
  await syncListingsPro(user);
  if (!(days > 0)) await enforceFreeLimit(user.id, content.pricing.freeListings);
  return user;
}

export async function setAwaitingProOrder(user, orderId) {
  user.awaitingProOrder = orderId;
  await saveUser(user);
}

// Günlük: Pro süresi biten firmaların ücretsiz plan sınırını aşan ilanları yayından kaldırılır.
// Hiç Pro olmamış firmalara dokunulmaz: sınır düşürülse bile önceden açılmış ilanları yayında kalır
// (yeni ilan ve yeniden yayınlama sınıra tabidir).
export async function enforceExpiredPro(content) {
  const now = nowIso();
  const counts = {};
  for (const x of await readIndex())
    if (x.status === "active" || x.status === "pending") counts[x.userId] = (counts[x.userId] || 0) + 1;
  const over = Object.keys(counts).filter((id) => counts[id] > content.pricing.freeListings);
  let hidden = 0;
  for (const id of over) {
    const user = await getUser(id);
    if (user?.proUntil && !isPro(user, now)) hidden += await enforceFreeLimit(id, content.pricing.freeListings);
  }
  return hidden;
}

// Eski modelde (ilan başına ücretli paket) kalan paket günleri, bir kereye mahsus firmanın Pro
// süresine çevrilir; böylece ödeme yapmış ya da promosyon kodu kullanmış kimse hak kaybetmez.
const MIGRATION_KEY = "meta/pro-migration-v1";
export async function migrateLegacyPackages() {
  const store = listingStore();
  if (await store.get(MIGRATION_KEY)) return 0;
  const now = Date.now();
  const remaining = {};
  for (const summary of await readIndex()) {
    const listing = await getListing(summary.id);
    if (!listing || listing.status === "rejected") continue;
    const left = Math.max(0, (Date.parse(listing.expiresAt || 0) || 0) - now) / DAY_MS + (listing.credit || 0);
    if (left >= 1) remaining[listing.userId] = Math.max(remaining[listing.userId] || 0, Math.ceil(left));
  }
  let migrated = 0;
  for (const user of await listUsers()) {
    const days = remaining[user.id];
    if (!days) continue;
    const until = new Date(now + days * DAY_MS).toISOString();
    if (!user.proUntil || user.proUntil < until) {
      user.proUntil = until;
      user.proSince ||= new Date(now).toISOString();
      await saveUser(user);
      await syncListingsPro(user);
      migrated++;
    }
  }
  await store.set(MIGRATION_KEY, new Date(now).toISOString());
  return migrated;
}
