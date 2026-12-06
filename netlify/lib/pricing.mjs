// Paketler: temel kullanım (ilan vermek, müşterinin doğrudan ulaşması) herkese ücretsizdir; isteğe bağlı
// Pro üyelik firmaya özeldir ve fiyatı hizmet segmentine (kategori kademesi) göre değişir. Dopingler
// ilan başına ayrıca satın alınabilir. Hiçbir işlemden komisyon alınmaz.

// Pro üyelik süreleri (promosyon kodları da bu sürelerden birine bağlanabilir)
export const PACKAGES = {
  monthly: { label: "1 Aylık", days: 30 },
  quarterly: { label: "3 Aylık", days: 90 },
  yearly: { label: "Yıllık (2 ay bedava)", days: 365 },
};

// Plan sınırları. Ücretsiz plandaki ilan sayısı yönetim panelinden değiştirilebilir (pricing.freeListings).
export const FREE_IMAGES = 12;
export const PRO_IMAGES = 30;
export const PRO_LISTINGS = 30;

export const SEGMENTS = {
  1: "Mekân, ses-ışık ve büyük organizasyon",
  2: "Catering, fotoğraf, müzik ve dekorasyon",
  3: "Çocuk eğlencesi ve animasyon",
};

// Planları karşılaştıran özellik listesi: [özellik, ücretsiz planda, Pro'da]. Paketler sayfası ve
// hesap paneli aynı listeyi gösterir.
export function planFeatures(content) {
  const free = content.pricing.freeListings;
  return [
    ["İlan sayısı", `${free} ilan`, "Sınırsız ilan"],
    ["İlan başına fotoğraf", `${FREE_IMAGES} fotoğraf`, `${PRO_IMAGES} fotoğraf`],
    ["Komisyon", "Yok", "Yok"],
    ["Müşteri sizi doğrudan arar, WhatsApp'tan yazar, teklif ister", true, true],
    ["Firma sayfası, yorumlar ve istatistikler", true, true],
    ["Randevu takvimi (ajanda) ve telefon takvimi", true, true],
    ["Kötü niyetli müşterilere karşı kara liste", true, true],
    ["Aramalarda ücretsiz ilanların üstünde çıkma", false, true],
    ['İlan ve firma sayfasında "Pro" rozeti', false, true],
    ["Ana sayfa vitrininde sırayla gösterim", false, true],
    ["Yeni teklif talebinde anında SMS bildirimi", false, true],
  ];
}

// Plan kartlarındaki kısa özellik listeleri
export function planHighlights(content) {
  return {
    free: [
      content.pricing.freeListings === 1
        ? "1 ilan, süresiz yayında"
        : `${content.pricing.freeListings} ilana kadar, süresiz yayın`,
      `İlan başına ${FREE_IMAGES} fotoğraf`,
      "%0 komisyon",
      "Müşteri sizi doğrudan arar, WhatsApp'tan yazar, teklif ister",
      "Firma sayfası, yorumlar ve istatistikler",
      "Randevu takvimi (ajanda)",
      "Kötü niyetli müşterilere karşı kara liste",
    ],
    pro: [
      "Ücretsiz plandaki her şey",
      "Sınırsız ilan",
      `İlan başına ${PRO_IMAGES} fotoğraf`,
      "Aramalarda ücretsiz ilanların üstünde",
      '"Pro organizatör" rozeti',
      "Ana sayfa vitrininde sırayla gösterim",
      "Yeni teklif talebinde anında SMS",
    ],
  };
}

export const DOPINGS = {
  showcase: { label: "Ana Sayfa Vitrini", where: "Ana sayfadaki vitrin alanında gösterilir", unit: "hafta" },
  categoryTop: {
    label: "Kategori Üst Sıra",
    where: "Kendi kategorisinin arama sonuçlarında en üstte çıkar",
    unit: "hafta",
  },
  highlight: { label: "Renkli Çerçeve & Rozet", where: "İlan kartı renkli çerçeve ve rozetle öne çıkar", unit: "ay" },
};

export const tierOf = (content, categoryId) => content.categories.find((c) => c.id === categoryId)?.tier || 3;

export const isProUntil = (until, now = new Date().toISOString()) => Boolean(until && until > now);

// Pro üyelik fiyatı: segment (1 üst, 2 orta, 3 mikro) ve süreye göre.
export function proPrice(content, tier, pkg) {
  if (content.pricing.freeMode) return 0;
  return content.pricing.tiers[`t${tier}`]?.[pkg] ?? 0;
}

export function dopingPrice(content, key) {
  return content.pricing.freeMode ? 0 : (content.pricing.dopings[key]?.price ?? 0);
}

export const applyDiscount = (price, percent) => Math.max(0, Math.round((price * (100 - (percent || 0))) / 100));

// Herkese açık fiyat tablosu (paketler sayfası, hesap ekranı ve /api/v1 için).
export function priceTable(content) {
  return {
    freeMode: content.pricing.freeMode,
    free: { listings: content.pricing.freeListings, images: FREE_IMAGES },
    pro: { listings: PRO_LISTINGS, images: PRO_IMAGES },
    segments: SEGMENTS,
    features: planFeatures(content),
    highlights: planHighlights(content),
    packages: Object.fromEntries(Object.entries(PACKAGES).map(([k, p]) => [k, p])),
    tiers: content.pricing.freeMode
      ? Object.fromEntries(
          Object.entries(content.pricing.tiers).map(([k, t]) => [k, { ...t, monthly: 0, quarterly: 0, yearly: 0 }]),
        )
      : content.pricing.tiers,
    dopings: Object.fromEntries(
      Object.entries(DOPINGS).map(([k, d]) => [
        k,
        { ...d, price: dopingPrice(content, k), days: content.pricing.dopings[k].days },
      ]),
    ),
    bank: content.pricing.bank,
  };
}
