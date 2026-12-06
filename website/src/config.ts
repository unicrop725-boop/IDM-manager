/**
 * The one place for the website's facts and links. Edit here, then redeploy.
 */
export const SITE = {
  name: "BoltGrab",
  tagline: "Downloads that don't give up",
  description:
    "BoltGrab is a fast download manager for Windows. It splits files across many connections, resumes after any interruption, and takes over downloads from Chrome, Edge and Brave.",
  language: "en",

  // Release details (shown on the download page and in structured data).
  version: "1.0.0",
  releaseDate: "28 November 2026", // shown on the changelog
  fileSize: "11.6 MB", // e.g. "42 MB" (leave empty to hide)
  sha256: "4B4A4D745C2D16493311E1746905AFA3006AAA70240DEFB66E9467CD13B83420", // SHA-256 of the installer (leave empty to hide)

  // Where "Download" buttons go: a direct link to the installer, or your releases page.
  downloadUrl: "/downloads/BoltGrab_1.0.0_x64-setup.exe",
  // Chrome Web Store / Edge Add-ons page, or local .zip download in /public/downloads/.
  extensionUrl: "/downloads/boltgrab-extension.zip",
  // Where "Buy" buttons go. The on-site /buy/ page sends the visitor to the Dodo Payments checkout (see DODO below).
  // Set a full URL here to use an external page instead.
  buyUrl: "/buy/",
  supportEmail: "support@boltgrab.online",
  // Address of the site's own API (server/license-server.cjs): buyer reviews and the admin panel. There are no customer accounts.
  // Set PUBLIC_API_URL when building, e.g. https://api.boltgrab.online. Payments and licenses do not use it: Dodo handles both.
  apiUrl: ((import.meta.env.PUBLIC_API_URL as string | undefined) || "").replace(/\/$/, ""),

  // Price (one paid plan, no free trial).
  priceUsd: "9",

  // Default picture for sharing links (1200x630, in /public).
  ogImage: "/img/og.png",
  // Name shown as the author of blog posts when a post does not set one.
  defaultAuthor: "BoltGrab Team",
  // Shown after the author name on blog cards.
  defaultAuthorRole: "Editorial",
} as const;

/**
 * Payments and license keys are handled by Dodo Payments (merchant of record): hosted checkout, the license key is
 * generated and emailed by Dodo, the app activates it with Dodo's license service, and refunds switch the key off by
 * themselves. There are no customer accounts on this site. Set these when building (public ids, not secrets):
 *   PUBLIC_DODO_PRODUCT_ID   the BoltGrab Pro product (pdt_...), Dodo dashboard > Products
 *   PUBLIC_DODO_BUSINESS_ID  your business id (bus_...), used for the customer-portal link (Dodo dashboard > Customers > Share Invite)
 *   PUBLIC_DODO_MODE         "test" to use Dodo's test mode; anything else (or unset) is live
 * The same product id must be set in the app: DODO_PRODUCT_ID in src-tauri/src/licensing.rs.
 */
const env = import.meta.env as Record<string, string | undefined>;
export const DODO = {
  productId: (env.PUBLIC_DODO_PRODUCT_ID || "pdt_0NtUNXJwvDMGQHlxEOyer").trim(),
  businessId: (env.PUBLIC_DODO_BUSINESS_ID || "bus_0NsnhMJXK1oiR9POmaeFh").trim(),
  test: (env.PUBLIC_DODO_MODE || "").trim().toLowerCase() === "test",
  // Set true while Dodo Live Mode verification is under review so /buy/ doesn't redirect to a disabled checkout link.
  maintenance: true,
} as const;

/** Dodo's hosted checkout for the product, returning to /thanks/ (Dodo adds the license key to that address). "" until configured. */
export const checkoutUrl = (): string => {
  if (DODO.maintenance || !/^pdt_[A-Za-z0-9]+$/.test(DODO.productId)) return "";
  const host = DODO.test ? "test.checkout.dodopayments.com" : "checkout.dodopayments.com";
  const back = new URL("/thanks/", import.meta.env.SITE || "https://boltgrab.online").href;
  return `https://${host}/buy/${DODO.productId}?quantity=1&redirect_url=${encodeURIComponent(back)}`;
};

/** Dodo's customer portal: the buyer enters their email, gets a sign-in link, and sees payments, invoices and license keys. "" until configured. */
export const portalUrl = (): string => {
  if (!/^bus_[A-Za-z0-9]+$/.test(DODO.businessId)) return "";
  return `https://${DODO.test ? "test." : ""}customer.dodopayments.com/login/${DODO.businessId}`;
};

export const buyHref = (): string =>
  SITE.buyUrl || `mailto:${SITE.supportEmail}?subject=${encodeURIComponent("BoltGrab Pro")}`;
