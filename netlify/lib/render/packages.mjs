// Organizatör paketleri sayfası (/paketler): ücretsiz plan ile Pro üyeliği yan yana, segmente göre Pro
// fiyatları, özellik karşılaştırması, dopingler ve sık sorulanlar.
import { formatPrice } from "../listings.mjs";
import { DOPINGS, FREE_IMAGES, PACKAGES, PRO_IMAGES, SEGMENTS, planFeatures, planHighlights } from "../pricing.mjs";
import { esc, icon, layout, pageHero } from "./layout.mjs";

const PERIODS = ["monthly", "quarterly", "yearly"];
const HEADS = { monthly: "Aylık", quarterly: "3 aylık", yearly: "Yıllık" };
const price = (n) => (n ? formatPrice(n) : "Ücretsiz");

function planCard({ pro, title, lead, amount, per, note, items, cta }) {
  return `<article class="plan-card${pro ? " is-pro" : ""}">
    ${pro ? `<span class="plan-tag">${icon("crown")}Öne çıkmak isteyenler için</span>` : ""}
    <h2>${esc(title)}</h2>
    <p class="plan-lead">${esc(lead)}</p>
    <p class="plan-price"><strong>${esc(amount)}</strong>${per ? `<span>${esc(per)}</span>` : ""}</p>
    <p class="plan-note">${esc(note)}</p>
    <ul class="plan-features">
      ${items.map((t) => `<li>${icon("check")}<span>${esc(t)}</span></li>`).join("")}
    </ul>
    <a class="btn ${pro ? "btn-primary" : "btn-action"} btn-block" href="${cta.href}">${esc(cta.label)}</a>
  </article>`;
}

function segmentTable(c) {
  const free = c.pricing.freeMode;
  const rows = [1, 2, 3].map((tier) => {
    const t = c.pricing.tiers[`t${tier}`];
    const examples = c.categories
      .filter((cat) => cat.tier === tier)
      .slice(0, 5)
      .map((cat) => cat.name)
      .join(", ");
    return `<tr>
      <th scope="row"><strong>${esc(SEGMENTS[tier])}</strong>${examples ? `<small>${esc(examples)}</small>` : ""}</th>
      ${PERIODS.map((p) => `<td data-label="${esc(PACKAGES[p].label)}">${free ? "Ücretsiz" : esc(formatPrice(t[p]))}</td>`).join("")}
    </tr>`;
  });
  return `<div class="price-table-wrap">
    <table class="price-table">
      <caption>Pro üyelik fiyatları</caption>
      <thead><tr><th scope="col">Hizmet segmenti</th>${PERIODS.map((p) => `<th scope="col">${esc(HEADS[p])}</th>`).join("")}</tr></thead>
      <tbody>${rows.join("")}</tbody>
    </table>
  </div>`;
}

function compareTable(c) {
  const cell = (v) =>
    v === true
      ? `<span class="cmp-yes" aria-label="Var">${icon("check")}</span>`
      : v === false
        ? `<span class="cmp-no" aria-label="Yok">—</span>`
        : esc(v);
  return `<div class="price-table-wrap">
    <table class="compare-table">
      <caption>Planları karşılaştırın</caption>
      <thead><tr><th scope="col">Özellik</th><th scope="col">Ücretsiz</th><th scope="col">Pro</th></tr></thead>
      <tbody>
        ${planFeatures(c)
          .map(
            ([label, free, pro]) =>
              `<tr><th scope="row">${esc(label)}</th><td>${cell(free)}</td><td>${cell(pro)}</td></tr>`,
          )
          .join("")}
      </tbody>
    </table>
  </div>`;
}

function dopingCards(c) {
  const icons = { showcase: "star", categoryTop: "rocket", highlight: "badge" };
  return `<div class="doping-cards">
    ${Object.entries(DOPINGS)
      .map(([key, d]) => {
        const p = c.pricing.dopings[key];
        return `<article class="doping-card">
          <span class="doping-card-icon">${icon(icons[key])}</span>
          <h3>${esc(d.label)}</h3>
          <p>${esc(d.where)}</p>
          <p class="doping-card-price"><strong>${c.pricing.freeMode ? "Ücretsiz" : esc(price(p.price))}</strong> / ${p.days} gün</p>
        </article>`;
      })
      .join("")}
  </div>`;
}

function faq(c) {
  const n = c.pricing.freeListings;
  const items = [
    [
      "Gerçekten ücretsiz mi?",
      "Evet. İlan vermek, müşterilerin sizi araması, WhatsApp'tan yazması ve teklif istemesi ücretsizdir; hiçbir işten komisyon alınmaz. Pro üyelik tamamen isteğe bağlıdır.",
    ],
    [
      "Pro fiyatım neye göre belirleniyor?",
      "Hizmet segmentinize göre. Birden fazla segmentte ilanınız varsa ilanlarınızdaki en üst segmentin fiyatı geçerlidir.",
    ],
    [
      "Ödemeyi nasıl yaparım?",
      "Şimdilik havale/EFT ile. Hesabınızdaki Paketim sayfasından Pro siparişi oluşturduğunuzda banka bilgileri ve sipariş numarası görünür; ödemeniz onaylanınca Pro üyeliğiniz başlar.",
    ],
    [
      "Süre bitince otomatik ücret alınır mı?",
      "Hayır. Kartınızdan otomatik çekim yapılmaz; süre bittiğinde isterseniz yeniden alırsınız.",
    ],
    [
      "Pro süresi bitince ilanlarıma ne olur?",
      `İlanlarınız silinmez, ücretsiz plana dönersiniz. En eski ${n === 1 ? "ilanınız" : `${n} ilanınız`} yayında kalır; diğerleri hesabınızda "Yayında değil" olarak durur ve Pro'ya yeniden geçtiğinizde tek tıkla yayına alınır. ${FREE_IMAGES} fotoğraftan fazlasını eklediğiniz ilanlardaki fotoğraflar da silinmez.`,
    ],
    ["İndirim kodumu nerede kullanırım?", "Hesabınızdaki Paketim sayfasında, Pro üyelik alırken."],
  ];
  return `<div class="faq">
    ${items
      .map(
        ([q, a]) => `<details class="faq-item">
          <summary>${esc(q)}<span class="faq-toggle" aria-hidden="true"></span></summary>
          <div class="faq-answer"><p>${esc(a)}</p></div>
        </details>`,
      )
      .join("")}
  </div>`;
}

export function renderPackages(c) {
  const s = c.settings;
  const free = c.pricing.freeMode;
  const fromPrice = Math.min(...[1, 2, 3].map((t) => c.pricing.tiers[`t${t}`].monthly).filter((n) => n > 0));
  const { free: freeItems, pro: proItems } = planHighlights(c);

  const body = `${pageHero({
    crumbs: [
      ["Ana sayfa", "/"],
      ["Paketler", ""],
    ],
    eyebrow: "Organizatörler için",
    title: "İlan vermek ücretsiz, komisyon yok",
    text: esc(
      "Temel kullanım herkese ücretsiz. Daha çok müşteriye görünmek isteyen firmalar için isteğe bağlı Pro üyelik var.",
    ),
  })}
  <section class="section plans-section">
    <div class="container">
      <div class="plans">
        ${planCard({
          title: "Ücretsiz",
          lead: "Her organizatör için, süresiz",
          amount: "0 ₺",
          per: "",
          note: "Kredi kartı gerekmez, komisyon yok.",
          items: freeItems,
          cta: { href: "/hesap/#kayit", label: "Ücretsiz ilan ver" },
        })}
        ${planCard({
          pro: true,
          title: "Pro",
          lead: "Aramalarda öne çıkın, sınırsız ilan verin",
          amount: free ? "Ücretsiz" : `${formatPrice(fromPrice)}`,
          per: free ? "kampanya döneminde" : "/ ay'dan başlayan",
          note: free
            ? "Kampanya süresince Pro üyelik ücretsiz."
            : "Fiyat hizmet segmentinize göre değişir (aşağıdaki tablo).",
          items: proItems,
          cta: { href: "/hesap/#paketim", label: "Pro'ya geç" },
        })}
      </div>
      <p class="plans-foot">${icon("shield")}Hiçbir işten komisyon alınmaz; müşteriyle anlaşma ve ödeme doğrudan sizinle müşteri arasındadır.</p>
    </div>
  </section>

  <section class="section section-tint" id="fiyatlar">
    <div class="container">
      <header class="section-head"><p class="eyebrow">Pro üyelik</p><h2>Segmentinize göre fiyatlar</h2>
        <p class="section-lead">Pro fiyatınız ilanlarınızdaki en üst segmente göre belirlenir. Yıllık alımda 2 ay bedava.</p></header>
      ${segmentTable(c)}
    </div>
  </section>

  <section class="section" id="karsilastir">
    <div class="container">
      <header class="section-head"><p class="eyebrow">Karşılaştırma</p><h2>Ücretsiz ve Pro arasındaki farklar</h2></header>
      ${compareTable(c)}
    </div>
  </section>

  <section class="section section-tint" id="dopingler">
    <div class="container">
      <header class="section-head"><p class="eyebrow">İsteğe bağlı</p><h2>Tek bir ilanı öne çıkarın</h2>
        <p class="section-lead">Ücretsiz ya da Pro, dilediğiniz ilan için ayrıca alınabilir.</p></header>
      ${dopingCards(c)}
    </div>
  </section>

  <section class="section" id="sss">
    <div class="container faq-wrap">
      <header class="section-head"><p class="eyebrow">Sıkça sorulanlar</p><h2>Paketler hakkında</h2></header>
      ${faq(c)}
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="plans-cta">
        <h2>İlk ilanınızı bugün ücretsiz verin</h2>
        <p>Birkaç dakikada firma hesabı açın; müşterileriniz sizi doğrudan arasın.</p>
        <a class="btn btn-action" href="/hesap/#kayit">${icon("plus")}Ücretsiz ilan ver</a>
      </div>
    </div>
  </section>`;
  return layout(c, {
    title: `Organizatör paketleri | ${s.siteName}`,
    description: `${s.siteName} üzerinde ilan vermek ücretsiz ve komisyonsuz. Daha çok öne çıkmak isteyen organizatörler için Pro üyelik: sınırsız ilan, ${PRO_IMAGES} fotoğraf, aramalarda üst sıra ve Pro rozeti.`,
    path: "/paketler",
    body,
  });
}
