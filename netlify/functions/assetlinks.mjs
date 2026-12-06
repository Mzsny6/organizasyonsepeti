// Android uygulamasının (Trusted Web Activity) bu siteye ait olduğunu Google'a kanıtlayan dosya.
// İmza parmak izleri yönetim panelinden (Marka & SEO > Android uygulaması) girilir; paket adı
// boşsa android/ klasöründeki uygulamanınki kullanılır.
import { getContent } from "../lib/content.mjs";

export const ANDROID_PACKAGE = "net.organizasyonsepeti.app";

export default async () => {
  const { settings } = await getContent();
  const fingerprints = settings.androidSha256
    .split("\n")
    .map((line) => line.trim().toUpperCase())
    .filter((line) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(line));
  const body = fingerprints.length
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: settings.androidPackage.trim() || ANDROID_PACKAGE,
            sha256_cert_fingerprints: fingerprints,
          },
        },
      ]
    : [];
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
};

export const config = { path: "/.well-known/assetlinks.json", method: ["GET", "HEAD"] };
