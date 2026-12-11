// Değerlendirme daveti: firma, telefonla ya da WhatsApp'tan anlaştığı müşterisine numaraya bağlı bir bağlantı gönderir.
// Müşteri aynı numarayla SMS doğrulaması yapıp firma sayfasında yorum yazar (bkz. netlify/lib/reviews.mjs).
import { api } from "/assets/js/ui.js";

export function inviteMessage(invite, company) {
  return [
    `Merhaba${invite.name ? ` ${invite.name}` : ""},`,
    `${company} olarak bizi tercih ettiğiniz için teşekkür ederiz. Hizmetimizi birkaç cümleyle değerlendirirseniz çok seviniriz:`,
    invite.url,
  ].join("\n");
}

export const inviteWhatsApp = (invite, company) =>
  `https://wa.me/${invite.wa}?text=${encodeURIComponent(inviteMessage(invite, company))}`;

// Tıklamayla çağrılmalı: pencere istekten önce açılır, yoksa tarayıcı açılır pencereyi engeller.
export async function sendReviewInvite({ phone, name }, company) {
  const win = window.open("", "_blank");
  if (win) win.opener = null;
  try {
    const { invite } = await api("/api/account/review-invites", { method: "POST", body: { phone, name } });
    const href = inviteWhatsApp(invite, company);
    if (win) win.location.href = href;
    else location.href = href;
    return invite;
  } catch (err) {
    win?.close();
    throw err;
  }
}
