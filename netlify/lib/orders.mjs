// Siparişler: Pro üyelik (firma) ve doping (ilan) satın alımları.
// Kartla ödeme altyapısı (iyzico/PayTR) bağlanana kadar ödemeler havale/EFT ile alınır ve panelden onaylanır.
import { getStore } from "@netlify/blobs";
import { randomBytes } from "node:crypto";
import { HttpError } from "./http.mjs";
import { addDoping, getListing } from "./listings.mjs";
import { DOPINGS, PACKAGES, SEGMENTS, applyDiscount, dopingPrice, proPrice } from "./pricing.mjs";
import { grantPro, segmentOf, setAwaitingProOrder } from "./pro.mjs";
import { checkPromo, redeemPromo } from "./promos.mjs";
import { getUser } from "./users.mjs";

const orderStore = () => getStore({ name: "orders", consistency: "strong" });
export const ORDER_ID = /^\d{13}-[a-f0-9]{8}$/;
export const ORDER_STATUSES = { awaiting: "Ödeme bekleniyor", paid: "Ödendi", cancelled: "İptal edildi" };

// Ödeme öncesi fiyat hesabı (kod kullanılmaz, yalnızca kontrol edilir).
// Pro: item = süre (monthly/quarterly/yearly), segment firmanın ilanlarından hesaplanır.
export async function quote(content, { type, item, promoCode, userId, tier }) {
  let price;
  let days;
  let label;
  let segment = 0;
  if (type === "pro") {
    if (!PACKAGES[item]) throw new HttpError(400, "Lütfen Pro üyelik süresini seçin.");
    segment = userId ? await segmentOf(content, userId, tier) : [1, 2, 3].includes(Number(tier)) ? Number(tier) : 3;
    price = proPrice(content, segment, item);
    days = PACKAGES[item].days;
    label = `Pro üyelik · ${PACKAGES[item].label.replace(/ \(.*\)/, "")}`;
  } else if (type === "doping") {
    if (!DOPINGS[item]) throw new HttpError(400, "Geçersiz doping.");
    price = dopingPrice(content, item);
    days = content.pricing.dopings[item].days;
    label = DOPINGS[item].label;
  } else {
    throw new HttpError(400, "Geçersiz sipariş türü.");
  }
  let promo = null;
  if (promoCode) {
    if (type !== "pro") throw new HttpError(400, "İndirim kodları yalnızca Pro üyelikte geçerlidir.");
    promo = await checkPromo(promoCode, { pkg: item, userId });
  }
  const amount = promo ? applyDiscount(price, promo.discountPercent) : price;
  return {
    type,
    item,
    label,
    days,
    segment,
    segmentName: SEGMENTS[segment] || "",
    price,
    discount: price - amount,
    amount,
    promo: promo?.code || "",
    discountPercent: promo?.discountPercent || 0,
  };
}

// listing yalnızca doping siparişlerinde gereklidir.
export async function createOrder(content, user, { type, item, promoCode, tier, listing = null }) {
  if (type === "doping" && !listing) throw new HttpError(400, "İlan bulunamadı.");
  if (type === "pro" && user.awaitingProOrder && (await getOrder(user.awaitingProOrder))?.status === "awaiting") {
    throw new HttpError(
      409,
      "Ödemesi beklenen bir Pro üyelik siparişiniz zaten var. Ödemeler sayfasından görebilirsiniz.",
    );
  }
  const q = await quote(content, { type, item, promoCode, tier, userId: user.id });
  if (q.promo) await redeemPromo(q.promo, user.id);
  const id = `${Date.now()}-${randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();
  const order = {
    id,
    no: `OS-${id.slice(-8).toUpperCase()}`,
    userId: user.id,
    company: user.company,
    listingId: listing?.id || "",
    listingTitle: listing?.title || "",
    type: q.type,
    item: q.item,
    label: q.label,
    days: q.days,
    segment: q.segment,
    price: q.price,
    discount: q.discount,
    amount: q.amount,
    promo: q.promo,
    status: q.amount === 0 ? "paid" : "awaiting",
    createdAt: now,
    paidAt: q.amount === 0 ? now : "",
  };
  await orderStore().setJSON(id, order);
  if (order.status === "paid") await applyOrder(order, { user, listing });
  else if (type === "pro") await setAwaitingProOrder(user, id);
  return order;
}

// Eski modelin ilan paketi siparişleri ("package") de Pro süresi olarak uygulanır.
async function applyOrder(order, { user, listing } = {}) {
  if (order.type === "pro" || order.type === "package") {
    // Kampanya (ücretsiz mod) siparişleri üst üste eklenmez; indirim kodları kişi başı bir kez kullanılır.
    const stack = order.price > 0 || Boolean(order.promo);
    await grantPro(user || order.userId, order.days, { orderId: order.id, stack });
    return;
  }
  listing ||= await getListing(order.listingId);
  if (listing) await addDoping(listing, order.item, order.days);
}

export async function getOrder(id) {
  if (!ORDER_ID.test(String(id))) return null;
  return orderStore().get(id, { type: "json" });
}

export async function confirmOrder(id) {
  const order = await getOrder(id);
  if (!order) throw new HttpError(404, "Sipariş bulunamadı.");
  if (order.status !== "awaiting") throw new HttpError(400, "Bu sipariş ödeme beklemiyor.");
  order.status = "paid";
  order.paidAt = new Date().toISOString();
  await orderStore().setJSON(order.id, order);
  await applyOrder(order);
  return order;
}

export async function cancelOrder(id) {
  const order = await getOrder(id);
  if (!order) throw new HttpError(404, "Sipariş bulunamadı.");
  if (order.status !== "awaiting") throw new HttpError(400, "Yalnızca ödeme bekleyen siparişler iptal edilebilir.");
  order.status = "cancelled";
  await orderStore().setJSON(order.id, order);
  if (order.type === "pro") {
    const user = await getUser(order.userId);
    if (user?.awaitingProOrder === order.id) await setAwaitingProOrder(user, "");
  }
  return order;
}

export async function listOrders({ userId } = {}) {
  const store = orderStore();
  const { blobs } = await store.list();
  const keys = blobs
    .map((b) => b.key)
    .sort()
    .reverse()
    .slice(0, 1000);
  const orders = (await Promise.all(keys.map((k) => store.get(k, { type: "json" })))).filter(Boolean);
  return userId ? orders.filter((o) => o.userId === userId) : orders;
}
