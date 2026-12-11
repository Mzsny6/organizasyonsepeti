// Uçtan uca API testi: organizatör kaydı → ücretsiz ilan → promosyonla Pro → onay → arama → SMS doğrulama →
// iletişim → teklif talebi → şifre sıfırlama → kara liste. Çalıştırma: npm test
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ADMIN_PASSWORD, Client, startServer } from "./helpers.mjs";

let server;
let admin;
let organizer;
let client;
let listing;
const ORGANIZER_MOBILE = "905321112233";
const CLIENT_MOBILE = "905339998877";

before(async () => {
  server = await startServer();
  admin = new Client(server.base);
  organizer = new Client(server.base);
  client = new Client(server.base);
});

after(() => server?.stop());

const listingInput = {
  title: "Düğün ve nişan fotoğrafçılığı",
  category: "fotografci",
  city: "İstanbul",
  district: "Kadıköy",
  description: "Düğün, nişan ve kına gecelerinde profesyonel fotoğraf ve video çekimi yapıyoruz.",
  priceMin: "15000",
  priceNote: "başlayan fiyatlarla",
  phone: "0532 111 22 33",
  whatsapp: true,
  events: ["dugun", "kina"],
  images: [],
};

async function verifyPhone(c, mobile) {
  const sent = await c.post("/api/v1/auth/send-otp", { phone: `0${mobile.slice(2)}` });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  const code = await server.otp(mobile);
  const verified = await c.post("/api/v1/auth/verify-otp", { phone: `0${mobile.slice(2)}`, code });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  return verified.data.user;
}

test("ana sayfa ve ilan listesi açılır", async () => {
  const home = await admin.get("/");
  assert.equal(home.status, 200);
  assert.match(home.data, /Organizasyon Sepeti/);
  assert.equal((await admin.get("/ilanlar")).status, 200);
  assert.equal((await admin.get("/olmayan-sayfa")).status, 404);
  // Google'da logo: favicon ve kuruluş logosu
  assert.match(home.data, /<link rel="icon" href="\/favicon.ico" sizes="48x48">/);
  assert.match(home.data, /"@type":"Organization"[^<]*"logo":"https:\/\/[^"]+\/assets\/img\/icon-512.png"/);
  const ico = await fetch(`${server.base}/favicon.ico`);
  assert.equal(ico.status, 200);
});

test("yönetici girişi ve promosyon kodu", async () => {
  assert.equal((await admin.post("/api/login", { password: "yanlis-sifre" })).status, 401);
  assert.equal((await admin.post("/api/login", { password: ADMIN_PASSWORD })).status, 200);
  const promo = await admin.post("/api/admin/promos", {
    code: "maya3ay",
    discountPercent: 100,
    package: "quarterly",
    maxUses: 100,
  });
  assert.equal(promo.status, 201);
  assert.equal(promo.data.promo.code, "MAYA3AY");
});

test("uygulama: manifest, çevrimdışı dosyası ve Android doğrulama dosyası", async () => {
  const manifest = await admin.get("/manifest.webmanifest");
  assert.equal(manifest.status, 200);
  assert.equal(manifest.data.id, "/");
  assert.equal((await admin.get("/sw.js")).status, 200);
  assert.equal((await admin.get("/offline.html")).status, 200);
  assert.deepEqual((await admin.get("/.well-known/assetlinks.json")).data, []);

  const content = (await admin.get("/api/content")).data;
  const fingerprint = Array.from({ length: 32 }, () => "AB").join(":");
  content.settings.androidSha256 = fingerprint.toLowerCase();
  assert.equal((await admin.put("/api/content", content)).status, 200);
  let [link] = (await admin.get("/.well-known/assetlinks.json")).data;
  assert.equal(link.target.package_name, "net.organizasyonsepeti.app", "paket adı boşsa android/ uygulamasınınki");
  assert.deepEqual(link.target.sha256_cert_fingerprints, [fingerprint]);

  content.settings.androidPackage = "net.organizasyonsepeti.twa";
  content.settings.playStoreUrl = "https://play.google.com/store/apps/details?id=net.organizasyonsepeti.twa";
  assert.equal((await admin.put("/api/content", content)).status, 200);
  [link] = (await admin.get("/.well-known/assetlinks.json")).data;
  assert.equal(link.target.package_name, "net.organizasyonsepeti.twa");
  assert.match((await admin.get("/")).data, /Android uygulaması/);
});

test("organizatör kaydı, ücretsiz ilan, promosyonla Pro üyelik ve onay", async () => {
  const bad = await organizer.post("/api/account/register", {
    name: "Ayşe Yılmaz",
    company: "Anı Fotoğraf",
    email: "ayse@example.com",
    phone: "0532 111 22 33",
    tcVkn: "12345678901",
    password: "sifre12345",
    acceptTerms: true,
  });
  assert.equal(bad.status, 400, "geçersiz T.C. kimlik numarası reddedilmeli");

  const reg = await organizer.post("/api/account/register", {
    name: "Ayşe Yılmaz",
    company: "Anı Fotoğraf",
    email: "ayse@example.com",
    phone: "0532 111 22 33",
    tcVkn: "1234567890",
    password: "sifre12345",
    acceptTerms: true,
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));

  // İlan vermek ücretsiz: sipariş oluşmaz, ilan onaya düşer
  const created = await organizer.post("/api/account/listings", listingInput);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.order, undefined);
  listing = created.data.listing;
  assert.equal(listing.status, "pending");

  let me = (await organizer.get("/api/account/me")).data;
  assert.equal(me.plan.pro, false);
  assert.equal(me.plan.open, 1);
  assert.equal(me.plan.listings, 1, "ücretsiz planda 1 ilan");
  assert.equal(me.plan.segment, 2, "fotoğrafçı orta segmentte");

  // Promosyon kodu yalnızca Pro üyelikte geçerli; MAYA3AY ile 3 ay Pro ücretsiz
  const quote = await organizer.post("/api/account/quote", { type: "pro", item: "quarterly", promo: "maya3ay" });
  assert.equal(quote.status, 200, JSON.stringify(quote.data));
  assert.equal(quote.data.quote.price, 1349);
  assert.equal(quote.data.quote.amount, 0);
  const pro = await organizer.post("/api/account/pro", { package: "quarterly", promo: "MAYA3AY" });
  assert.equal(pro.status, 201, JSON.stringify(pro.data));
  assert.equal(pro.data.order.amount, 0, "MAYA3AY ile 3 aylık Pro ücretsiz olmalı");
  assert.equal(pro.data.order.status, "paid");
  assert.equal(pro.data.order.type, "pro");
  me = (await organizer.get("/api/account/me")).data;
  assert.equal(me.plan.pro, true);
  assert.equal(me.plan.images, 30);
  const days = (Date.parse(me.plan.proUntil) - Date.now()) / 864e5;
  assert.ok(days > 89 && days <= 90, `3 ay Pro: ${days}`);
  assert.equal(
    (await organizer.post("/api/account/pro", { package: "quarterly", promo: "MAYA3AY" })).status,
    400,
    "aynı kod ikinci kez kullanılamaz",
  );

  // Onaylanmadan yayında görünmez
  assert.equal((await client.get(`/api/v1/listings/${listing.id}`)).status, 404);

  const approved = await admin.post(`/api/admin/listings/${listing.id}/moderate`, { status: "active" });
  assert.equal(approved.status, 200, JSON.stringify(approved.data));

  const search = await client.get("/api/v1/listings?kategori=fotografci&il=%C4%B0stanbul");
  assert.equal(search.status, 200);
  assert.equal(search.data.total, 1);
  assert.equal(search.data.items[0].id, listing.id);
  assert.equal(search.data.items[0].phone, undefined, "arama sonucunda telefon yer almamalı");
  assert.equal(search.data.items[0].pro, true, "Pro firmanın ilanı işaretli");
  assert.equal(search.data.items[0].proUntil, undefined);

  const page = await client.get(`/ilan/${listing.slug}-${listing.id}`);
  assert.equal(page.status, 200);
  assert.match(page.data, /Teklif İste/);
  assert.equal((await client.get(`/ilan/eski-baslik-${listing.id}`)).status, 301);
});

test("firma sayfası, site haritası ve favoriler", async () => {
  const page = await client.get(`/ilan/${listing.slug}-${listing.id}`);
  const firmHref = /href="(\/firma\/[^"]+)"/.exec(page.data)?.[1];
  assert.ok(firmHref, "ilan sayfasında firma bağlantısı olmalı");
  const firm = await client.get(firmHref);
  assert.equal(firm.status, 200);
  assert.match(firm.data, /Anı Fotoğraf/);
  assert.ok(firm.data.includes(listing.id), "firma sayfasında ilan listelenmeli");
  const renamed = await client.get(firmHref.replace(/\/firma\/.*-([a-f0-9]{12})$/, "/firma/eski-ad-$1"));
  assert.equal(renamed.status, 301);
  assert.equal(renamed.headers.get("location"), firmHref);
  assert.equal((await client.get("/firma/olmayan-firma-000000000000")).status, 404);

  const sitemap = await client.get("/sitemap.xml");
  assert.ok(sitemap.data.includes(firmHref));
  assert.ok(sitemap.data.includes(listing.id));

  const empty = await new Client(server.base).get("/favoriler");
  assert.equal(empty.status, 200);
  assert.ok(!empty.data.includes('class="card-listing'));
  const visitor = new Client(server.base);
  visitor.cookies.set("os_fav", `${listing.id}.gecersiz.0000000000`);
  const favorites = await visitor.get("/favoriler");
  assert.ok(favorites.data.includes('class="card-listing'));
  assert.equal(favorites.headers.get("cache-control"), "private, no-store");
});

test("hizmet ve il sayfaları: temiz adres, yönlendirme, site haritası", async () => {
  const redirect = await client.get("/ilanlar?q=&kategori=fotografci&il=%C4%B0stanbul&ilce=&min=&max=");
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get("location"), "/hizmet/fotografci/istanbul");

  const landing = await client.get("/hizmet/fotografci/istanbul");
  assert.equal(landing.status, 200);
  assert.ok(landing.data.includes(listing.id));
  assert.match(landing.data, /<title>İstanbul Etkinlik Fotoğrafçısı İlanları ve Fiyatları/);
  assert.match(landing.data, /rel="canonical" href="https:\/\/organizasyonsepeti\.net\/hizmet\/fotografci\/istanbul"/);

  assert.ok((await client.get("/il/istanbul")).data.includes(listing.id));
  assert.ok((await client.get("/etkinlik/kina")).data.includes(listing.id));
  assert.equal((await client.get("/hizmet/fotografci?sayfa=1")).status, 301);
  assert.equal((await client.get("/hizmet/olmayan-hizmet")).status, 404);
  assert.equal((await client.get("/hizmet/fotografci/atlantis")).status, 404);
  assert.equal(
    (await client.get("/ilanlar?kategori=fotografci&q=d%C3%BC%C4%9F%C3%BCn")).status,
    200,
    "serbest aramada yönlendirme yok",
  );

  const sitemap = (await client.get("/sitemap.xml")).data;
  for (const path of ["/hizmet/fotografci", "/hizmet/fotografci/istanbul", "/il/istanbul", "/etkinlik/kina"]) {
    assert.ok(sitemap.includes(`https://organizasyonsepeti.net${path}</loc>`), path);
  }
  assert.ok(!sitemap.includes("/hizmet/palyaco<"), "ilanı olmayan hizmet site haritasında yer almaz");
});

test("ilan görüntülenme sayacı botları saymaz", async () => {
  const view = (headers) => client.req("POST", "/api/v1/analytics/view", { listingId: listing.id }, headers);
  assert.equal((await view({ "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" })).status, 200);
  assert.equal((await view({ "User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" })).status, 200);
  assert.equal((await client.req("POST", "/api/v1/analytics/view", { listingId: "0000000000" })).status, 404);
  const me = await organizer.get("/api/account/me");
  assert.equal(me.data.listings[0].stats.view, 1);
});

test("iletişim bariyeri: SMS doğrulamasından sonra telefon görünür", async () => {
  const gated = await client.get(`/api/v1/listings/${listing.id}/contact?type=phone`);
  assert.equal(gated.status, 403);
  assert.equal(gated.data.needsVerification, true);

  const user = await verifyPhone(client, CLIENT_MOBILE);
  assert.equal(user.role, "client");

  const contact = await client.get(`/api/v1/listings/${listing.id}/contact?type=phone`);
  assert.equal(contact.status, 200);
  assert.equal(contact.data.phone, "0532 111 22 33");
});

test("teklif talebi gönderilir, organizatör görür ve durumunu değiştirir", async () => {
  const anonymous = new Client(server.base);
  const blocked = await anonymous.post(`/api/v1/listings/${listing.id}/request`, {
    name: "Mehmet",
    phone: "05001112233",
    message: "Doğrulamasız talep denemesi yapıyorum.",
  });
  assert.equal(blocked.status, 403, "bariyer açıkken doğrulamasız talep reddedilmeli");

  const tooShort = await client.post(`/api/v1/listings/${listing.id}/request`, { name: "Mehmet", message: "kısa" });
  assert.equal(tooShort.status, 400);

  const eventDate = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
  const sent = await client.post(`/api/v1/listings/${listing.id}/request`, {
    name: "Mehmet Kaya",
    eventDate,
    guests: "150",
    event: "kina",
    message: "Kadıköy'de akşam kına gecemiz var, fiyat alabilir miyim?",
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  assert.equal(sent.data.company, "Anı Fotoğraf");

  const again = await client.post(`/api/v1/listings/${listing.id}/request`, {
    name: "Mehmet Kaya",
    message: "Aynı gün ikinci kez talep gönderiyorum.",
  });
  assert.equal(again.status, 429, "aynı ilana günde bir talep");

  const me = await organizer.get("/api/account/me");
  assert.equal(me.data.newRequests, 1);
  assert.equal(me.data.listings[0].stats.request, 1);

  const { requests } = (await organizer.get("/api/account/requests")).data;
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.name, "Mehmet Kaya");
  assert.equal(request.phone, "0533 999 88 77");
  assert.equal(request.phoneVerified, true);
  assert.equal(request.guests, 150);
  assert.equal(request.eventDate, eventDate);

  // Başka bir üye bu talebe erişemez
  const stranger = await client.put(`/api/account/requests/${request.id}`, { status: "won" });
  assert.equal(stranger.status, 403);

  const updated = await organizer.put(`/api/account/requests/${request.id}`, { status: "contacted", note: "Arandı" });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.request.status, "contacted");
  assert.equal((await organizer.get("/api/account/me")).data.newRequests, 0);

  const mine = await client.get("/api/account/sent-requests");
  assert.equal(mine.data.requests.length, 1);
  assert.equal(mine.data.requests[0].seen, true);
  assert.equal(mine.data.requests[0].note, undefined, "organizatörün notu müşteriye gösterilmemeli");

  const own = await organizer.post(`/api/v1/listings/${listing.id}/request`, {
    name: "Ayşe",
    message: "Kendi ilanıma talep göndermeyi deniyorum.",
  });
  assert.equal(own.status, 400);
});

test("değerlendirme: yalnızca teklif isteyen müşteri yazar, yönetici onaylar, firma yanıtlar", async () => {
  const organizerId = (await organizer.get("/api/account/me")).data.user.id;
  const url = `/api/v1/firms/${organizerId}/reviews`;
  const review = { rating: 4, name: "Mehmet Kaya", comment: "Çok ilgili ve dakiklerdi, fotoğraflar harika çıktı." };

  const empty = await client.get(url);
  assert.equal(empty.status, 200);
  assert.equal(empty.data.summary, null);

  const anonymous = await new Client(server.base).post(url, review);
  assert.equal(anonymous.status, 403);
  assert.equal(anonymous.data.needsVerification, true);

  const stranger = new Client(server.base);
  await verifyPhone(stranger, "905350000001");
  assert.equal((await stranger.post(url, review)).status, 403, "teklif istememiş müşteri yorum yazamaz");

  assert.equal((await client.post(url, { ...review, rating: 9 })).status, 400);
  const created = await client.post(url, review);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal((await client.post(url, review)).status, 409, "aynı firmaya ikinci yorum yazılamaz");
  assert.equal((await client.get(url)).data.reviews.length, 0, "onaydan önce yayınlanmaz");

  const summary = await admin.get("/api/admin/summary");
  assert.equal(summary.data.pendingReviews, 1);
  const [pending] = (await admin.get("/api/admin/reviews")).data.reviews;
  assert.equal(pending.status, "pending");
  const published = await admin.req("PATCH", `/api/admin/reviews/${organizerId}/${pending.id}`, {
    status: "published",
  });
  assert.equal(published.status, 200);

  const visible = (await client.get(url)).data;
  assert.equal(visible.reviews.length, 1);
  assert.equal(visible.reviews[0].authorName, "Mehmet K.", "tam ad yayınlanmaz");
  assert.equal(visible.reviews[0].authorId, undefined);
  assert.deepEqual(visible.summary, { avg: 4, count: 1 });

  const firmHref = /href="(\/firma\/[^"#]+)/.exec((await client.get(`/ilan/${listing.slug}-${listing.id}`)).data)[1];
  const firm = (await client.get(firmHref)).data;
  assert.ok(firm.includes("Mehmet K."));
  assert.ok(firm.includes('"aggregateRating"'));
  assert.ok((await client.get("/hizmet/fotografci")).data.includes("rating-badge"), "ilan kartında yıldız görünür");

  assert.equal((await client.post(`/api/account/reviews/${pending.id}/reply`, { text: "Teşekkürler!" })).status, 403);
  const reply = await organizer.post(`/api/account/reviews/${pending.id}/reply`, { text: "Teşekkür ederiz!" });
  assert.equal(reply.status, 200);
  assert.equal((await client.get(url)).data.reviews[0].reply, "Teşekkür ederiz!");
});

test("değerlendirme daveti: firma numaraya bağlı bağlantı gönderir, yalnızca o numara yorum yazar", async () => {
  const organizerId = (await organizer.get("/api/account/me")).data.user.id;
  const url = `/api/v1/firms/${organizerId}/reviews`;
  const INVITED = "905301234567";
  const review = { rating: 5, name: "Selin Aksoy", comment: "Kına gecemizde her şey çok güzeldi, zamanında geldiler." };

  assert.equal((await client.post("/api/account/review-invites", { phone: INVITED })).status, 403, "ziyaretçi davet açamaz");
  assert.equal((await organizer.post("/api/account/review-invites", { phone: "12345" })).status, 400);

  const created = await organizer.post("/api/account/review-invites", { phone: "0530 123 45 67", name: "Selin" });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const { invite } = created.data;
  assert.match(invite.token, /^[A-Za-z0-9_-]{16}$/);
  assert.equal(invite.wa, INVITED);
  assert.equal(invite.status, "pending");
  const link = new URL(invite.url);
  assert.match(link.pathname, /^\/firma\/.+-[a-f0-9]{12}$/);
  assert.equal(link.searchParams.get("davet"), invite.token);
  assert.equal(link.hash, "#degerlendir");
  const renamed = await client.get(link.pathname.replace(/^\/firma\/[^/]*-/, "/firma/eski-ad-") + link.search);
  assert.equal(renamed.status, 301);
  assert.equal(renamed.headers.get("location"), link.pathname + link.search, "yönlendirmede davet kodu korunur");
  const again = await organizer.post("/api/account/review-invites", { phone: INVITED });
  assert.equal(again.data.invite.token, invite.token, "aynı numaraya bekleyen davet tekrar kullanılır");
  assert.equal(again.data.invite.name, "Selin");

  // Başka numarayla doğrulanmış biri bağlantıyı kullanamaz
  const other = new Client(server.base);
  await verifyPhone(other, "905301234568");
  const wrong = await other.post(url, { ...review, invite: invite.token });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.data.wrongPhone, true);
  assert.match(wrong.data.error, /0530 \*\*\* \*\* 67/);

  const invited = new Client(server.base);
  await verifyPhone(invited, INVITED);
  assert.equal((await invited.post(url, review)).status, 403, "davetsiz yorum yazılamaz");
  assert.equal((await invited.post(url, { ...review, invite: "AAAAAAAAAAAAAAAA" })).status, 403, "yanlış kod");
  const posted = await invited.post(url, { ...review, invite: invite.token });
  assert.equal(posted.status, 201, JSON.stringify(posted.data));
  assert.equal((await invited.post(url, { ...review, invite: invite.token })).status, 409, "ikinci yorum yazılamaz");

  const invites = (await organizer.get("/api/account/review-invites")).data.invites;
  assert.equal(invites.length, 1);
  assert.equal(invites[0].status, "used");
  assert.ok(invites[0].url.includes(`davet=${invite.token}`));

  const pending = (await admin.get("/api/admin/reviews")).data.reviews.find((r) => r.authorName === "Selin A.");
  assert.equal(pending.source, "invite");
  assert.equal(pending.status, "pending");
  await admin.req("PATCH", `/api/admin/reviews/${organizerId}/${pending.id}`, { status: "published" });
  const visible = (await client.get(url)).data;
  assert.equal(visible.summary.count, 2);
  assert.ok(visible.reviews.some((r) => r.authorName === "Selin A."));
});

test("ajanda: saat aralığı, günlük kapasite, kapalı gün ve telefon takvimi", async () => {
  const date = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
  const base = { clientName: "Zeynep Arslan", clientPhone: "0533 444 55 66", eventDate: date, status: "confirmed" };
  const first = await organizer.post("/api/account/bookings", { ...base, eventTime: "10:00", endTime: "13:00" });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  const second = { ...base, clientName: "Can Demir", eventTime: "18:00", endTime: "22:00" };
  assert.equal((await organizer.post("/api/account/bookings", second)).status, 409, "kapasite 1");

  const capacity = await organizer.put("/api/account/agenda", { dailyCapacity: 2 });
  assert.equal(capacity.data.dailyCapacity, 2);
  assert.equal((await organizer.post("/api/account/bookings", second)).status, 201, "kapasite 2, saatler ayrı");
  const clash = { ...base, clientName: "Ali", eventTime: "12:00", endTime: "14:00" };
  assert.equal((await organizer.post("/api/account/bookings", clash)).status, 409, "kapasite doldu");
  assert.equal(
    (await organizer.post("/api/account/bookings", { ...base, eventTime: "15:00", endTime: "14:00" })).status,
    400,
  );

  let busy = (await organizer.get("/api/v1/organizer/calendar")).data.busy;
  assert.ok(busy.includes(date), "kapasite dolan gün ilanda dolu görünür");
  const closedDay = new Date(Date.now() + 61 * 864e5).toISOString().slice(0, 10);
  const block = await organizer.post("/api/account/bookings", { kind: "block", eventDate: closedDay, note: "İzin" });
  assert.equal(block.status, 201);
  assert.equal(block.data.booking.clientName, "Kapalı");
  busy = (await organizer.get("/api/v1/organizer/calendar")).data.busy;
  assert.ok(busy.includes(closedDay), "kapalı gün ilanda dolu görünür");
  assert.equal(
    (await organizer.post("/api/account/bookings", { ...base, eventDate: closedDay })).status,
    409,
    "kapalı güne iş eklenemez",
  );

  assert.equal((await organizer.get("/api/account/agenda")).data.icsUrl, "");
  const { icsUrl } = (await organizer.post("/api/account/agenda/ics", {})).data;
  const path = new URL(icsUrl).pathname;
  const feed = await new Client(server.base).get(path);
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get("content-type"), /text\/calendar/);
  assert.ok(feed.data.includes("SUMMARY:Zeynep Arslan"));
  assert.ok(feed.data.includes("SUMMARY:Kapalı · İzin"));
  const renewed = (await organizer.post("/api/account/agenda/ics", {})).data.icsUrl;
  assert.notEqual(renewed, icsUrl);
  assert.equal((await new Client(server.base).get(path)).status, 404, "eski bağlantı çalışmaz");
  assert.equal((await new Client(server.base).get("/takvim/yanlis.ics")).status, 404);
  assert.equal((await client.get("/api/account/agenda")).status, 403, "ziyaretçi ajandaya erişemez");
});

test("şifremi unuttum: doğrulanmış telefona gelen kodla yeni şifre", async () => {
  await verifyPhone(organizer, ORGANIZER_MOBILE);
  const me = await organizer.get("/api/account/me");
  assert.equal(me.data.user.phoneVerified, true);
  assert.equal(me.data.user.role, "organizer");

  const visitor = new Client(server.base);
  const unknown = await visitor.post("/api/account/reset/start", { email: "yok@example.com" });
  assert.equal(unknown.status, 200, "kayıtlı olmayan e-postada da aynı yanıt dönmeli");

  const start = await visitor.post("/api/account/reset/start", { email: "AYSE@example.com" });
  assert.equal(start.status, 200);
  const code = await server.otp(ORGANIZER_MOBILE);

  const wrong = await visitor.post("/api/account/reset/finish", {
    email: "ayse@example.com",
    code: code === "000000" ? "111111" : "000000",
    password: "yeni-sifre-123",
  });
  assert.equal(wrong.status, 400);

  const done = await visitor.post("/api/account/reset/finish", {
    email: "ayse@example.com",
    code,
    password: "yeni-sifre-123",
  });
  assert.equal(done.status, 200, JSON.stringify(done.data));

  // Eski oturum geçersiz olur, yeni şifreyle giriş yapılır
  assert.equal((await organizer.get("/api/account/me")).status, 401);
  assert.equal(
    (await organizer.post("/api/account/login", { email: "ayse@example.com", password: "sifre12345" })).status,
    401,
  );
  const login = await organizer.post("/api/account/login", { email: "ayse@example.com", password: "yeni-sifre-123" });
  assert.equal(login.status, 200);
});

test("kara liste: iki farklı organizatörden ihbar alan numara engellenir", async () => {
  const second = new Client(server.base);
  const reg = await second.post("/api/account/register", {
    name: "Can Demir",
    company: "Demir Ses Işık",
    email: "renkli.balon@example.com",
    phone: "0544 000 11 22",
    tcVkn: "9876543210",
    password: "sifre12345",
    acceptTerms: true,
  });
  assert.equal(reg.status, 201);

  const first = await organizer.post("/api/v1/reports/blacklist", { phone: "0533 999 88 77", reason: "kapida-iptal" });
  assert.equal(first.status, 201);
  assert.equal(first.data.blocked, false);
  const dup = await organizer.post("/api/v1/reports/blacklist", { phone: "0533 999 88 77", reason: "kapida-iptal" });
  assert.equal(dup.status, 409, "aynı organizatör ikinci kez ihbar edemez");
  const secondReport = await second.post("/api/v1/reports/blacklist", { phone: "05339998877", reason: "sahte-adres" });
  assert.equal(secondReport.data.blocked, true);

  const otp = await new Client(server.base).post("/api/v1/auth/send-otp", { phone: "0533 999 88 77" });
  assert.equal(otp.status, 403);
  const contact = await client.get(`/api/v1/listings/${listing.id}/contact?type=phone`);
  assert.equal(contact.status, 403);
});

test("hesap silinince teklif talepleri de silinir", async () => {
  const removed = await client.del("/api/account", {});
  assert.equal(removed.status, 200);
  const { requests } = (await organizer.get("/api/account/requests")).data;
  assert.equal(requests.length, 0);
  const organizerId = (await organizer.get("/api/account/me")).data.user.id;
  const reviews = (await organizer.get(`/api/v1/firms/${organizerId}/reviews`)).data;
  assert.deepEqual(
    reviews.reviews.map((r) => r.authorName),
    ["Selin A."],
    "silinen üyenin yorumu da silinir, davetle yazılan kalır",
  );
  assert.deepEqual(reviews.summary, { avg: 5, count: 1 });
});

test("ziyaret istatistikleri: çerezsiz sayım, kaynaklar ve olaylar", async () => {
  const visit = (body, ua) =>
    new Client(server.base).req("POST", "/api/v1/analytics/pageview", body, { "User-Agent": ua });
  const mobile = "Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36";
  const desktop = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36";
  await visit({ path: "/", ref: "https://www.google.com/" }, mobile);
  await visit({ path: `/ilan/${listing.slug}-${listing.id}`, ref: `${server.base}/` }, mobile);
  await visit({ path: "/ilanlar", q: "Palyaço  Gösterisi", utm: "instagram" }, desktop);
  await visit({ path: "/admin/" }, desktop);
  await visit({ path: "/" }, "Mozilla/5.0 (compatible; Googlebot/2.1)");

  const r = (await admin.get("/api/admin/analytics?days=7")).data;
  assert.equal(r.totals.views, 3, "panel sayfaları ve botlar sayılmaz");
  assert.equal(r.totals.visitors, 2);
  assert.deepEqual(
    Object.fromEntries(r.sources.map((x) => [x.key, x.count])),
    { Google: 1, Instagram: 1 },
    "site içi gezinti kaynak olarak sayılmaz",
  );
  assert.deepEqual(Object.fromEntries(r.devices.map((x) => [x.key, x.count])), { Mobil: 1, Masaüstü: 1 });
  assert.deepEqual(r.searches, [{ key: "palyaço gösterisi", count: 1 }]);
  assert.equal(r.pages.find((p) => p.key.startsWith("/ilan/")).title, listing.title);
  assert.equal(r.pages.find((p) => p.key === "/").title, "Ana sayfa");
  assert.equal(r.daily.length, 7);
  assert.equal(r.daily.at(-1).views, 3);
  assert.equal(
    r.hours.reduce((a, b) => a + b, 0),
    3,
  );
  assert.deepEqual(r.totals.events, { signup: 2, listing: 1, phone: 1, request: 1, review: 2 });
  assert.equal((await new Client(server.base).get("/api/admin/analytics")).status, 401, "yalnızca yönetici görür");
  assert.equal((await admin.get("/api/admin/summary")).data.today.views, 3);
});

test("ilan fotoğrafı: yönetim paneli oturumu açıkken de organizatöre ait yüklenir", async () => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  // Aynı tarayıcıda hem yönetim paneline hem organizatör hesabına girilmiş
  const both = new Client(server.base);
  both.cookies = new Map([...organizer.cookies, ...admin.cookies]);
  const upload = async (c, path, headers = {}) => {
    const res = await fetch(server.base + path, {
      method: "POST",
      headers: {
        "Content-Type": "image/png",
        Cookie: [...c.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...headers,
      },
      body: png,
    });
    return { status: res.status, data: await res.json() };
  };
  const newListing = (c, images) =>
    c.post("/api/account/listings", { ...listingInput, title: "Fotoğraflı ikinci ilan başlığı", images });

  const mine = await upload(both, "/api/media?for=listing");
  assert.equal(mine.status, 201, JSON.stringify(mine.data));
  assert.match(mine.data.key, /^u/, "organizatör fotoğrafı olarak kaydedilmeli");
  const created = await newListing(both, [mine.data.url]);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.deepEqual(created.data.listing.images, [mine.data.url]);

  // Tarayıcıda eski sayfa kodu kalmışsa: /hesap sayfasından gelen yükleme yine organizatörün
  const fromAccount = await upload(both, "/api/media", { Referer: `${server.base}/hesap/` });
  assert.match(fromAccount.data.key, /^u/);

  // Daha önce yönetici adına kaydedilmiş fotoğraf, aynı kişi yöneticiyse ilana aktarılır
  const site = await upload(both, "/api/media");
  assert.match(site.data.key, /^s/, "yönetim panelinden yüklenen site görseli olarak kalmalı");
  const adopted = await newListing(both, [site.data.url, mine.data.url]);
  assert.equal(adopted.status, 201, JSON.stringify(adopted.data));
  const [moved] = adopted.data.listing.images;
  assert.equal(moved, `/media/u${site.data.key.slice(1)}`);
  assert.equal((await fetch(server.base + moved)).status, 200);
  assert.equal((await fetch(server.base + site.data.url)).status, 404, "eski site görseli kaldırılır");

  // Yönetici olmayan üye site görselini kendi ilanında kullanamaz
  const other = await upload(admin, "/api/media");
  const rejected = await newListing(organizer, [other.data.url]);
  assert.equal(rejected.status, 400);
  assert.match(rejected.data.error, /yeniden yükleyin/);
  assert.equal((await upload(new Client(server.base), "/api/media?for=listing")).status, 401);
});

test("paketler: sayfa, ücretsiz plan sınırı, yönetici Pro hediyesi ve kampanya modu", async () => {
  const page = await client.get("/paketler");
  assert.equal(page.status, 200);
  assert.match(page.data, /İlan vermek ücretsiz, komisyon yok/);
  assert.match(page.data, /9\.990 ₺/);
  assert.ok((await client.get("/sitemap.xml")).data.includes("/paketler"));

  const firm = new Client(server.base);
  const reg = await firm.post("/api/account/register", {
    name: "Can Demir",
    company: "Renkli Balon",
    email: "pro.deneme@example.com",
    phone: "0532 444 55 66",
    tcVkn: "1234567890",
    password: "sifre12345",
    acceptTerms: true,
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const add = (n) =>
    firm.post("/api/account/listings", {
      ...listingInput,
      category: "palyaco",
      title: `Doğum günü palyaço gösterisi ${n}`,
      phone: "0532 444 55 66",
    });
  assert.equal((await add(1)).status, 201);
  const blocked = await add(2);
  assert.equal(blocked.status, 403, "ücretsiz planda 1 ilan sınırı");
  assert.match(blocked.data.error, /Pro/);

  let me = (await firm.get("/api/account/me")).data;
  assert.deepEqual([me.plan.open, me.plan.listings, me.plan.segment], [1, 1, 3]);

  // Yönetici Pro hediye eder → sınırsız ilan
  const gift = await admin.post(`/api/admin/users/${me.user.id}/pro`, { days: 30 });
  assert.equal(gift.status, 200, JSON.stringify(gift.data));
  for (const n of [2, 3]) assert.equal((await add(n)).status, 201);
  assert.equal((await admin.get("/api/admin/summary")).data.proMembers, 2);

  // Pro kaldırılınca en eski ilan açık kalır, fazlası yayından kaldırılır ve yeniden açılamaz
  assert.equal((await admin.post(`/api/admin/users/${me.user.id}/pro`, { days: 0 })).status, 200);
  me = (await firm.get("/api/account/me")).data;
  assert.equal(me.plan.pro, false);
  assert.equal(me.plan.open, 1);
  const hiddenTitles = me.listings.filter((x) => x.status === "passive").map((x) => x.title);
  assert.deepEqual(hiddenTitles.sort(), ["Doğum günü palyaço gösterisi 2", "Doğum günü palyaço gösterisi 3"]);
  const hidden = me.listings.find((x) => x.status === "passive");
  const reopen = await firm.post(`/api/account/listings/${hidden.id}/status`, { active: true });
  assert.equal(reopen.status, 403);

  // Kampanya modu: Pro ücretsiz ama tekrar tekrar alınarak süre biriktirilemez
  const content = (await admin.get("/api/content")).data;
  content.pricing.freeMode = true;
  assert.equal((await admin.put("/api/content", content)).status, 200);
  for (let i = 0; i < 2; i++) {
    const order = await firm.post("/api/account/pro", { package: "yearly" });
    assert.equal(order.status, 201, JSON.stringify(order.data));
    assert.equal(order.data.order.amount, 0);
  }
  me = (await firm.get("/api/account/me")).data;
  const days = (Date.parse(me.plan.proUntil) - Date.now()) / 864e5;
  assert.ok(days > 364 && days <= 365, `kampanya Pro'su üst üste eklenmemeli: ${days}`);
  content.pricing.freeMode = false;
  assert.equal((await admin.put("/api/content", content)).status, 200);

  // Ücretli Pro siparişi: havale bekler, ikinci sipariş engellenir
  await admin.post(`/api/admin/users/${me.user.id}/pro`, { days: 0 });
  const paid = await firm.post("/api/account/pro", { package: "monthly" });
  assert.equal(paid.status, 201);
  assert.equal(paid.data.order.status, "awaiting");
  assert.equal(paid.data.order.amount, 249);
  assert.equal((await firm.post("/api/account/pro", { package: "yearly" })).status, 409);
  const confirmed = await admin.post(`/api/admin/orders/${paid.data.order.id}/confirm`, {});
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  me = (await firm.get("/api/account/me")).data;
  assert.equal(me.plan.pro, true);
  assert.equal(me.plan.awaitingOrder, "");
});
