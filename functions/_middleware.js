import { isInvitedBetaUser } from "./_shared/beta-access.js";

const BETA_PATH = /^\/beta(?:\/|$)/;
const CUSTOM_HOST = /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z\d](?:[a-z\d-]*[a-z\d])?$/;

function hasNormalizedBetaPath(pathname) {
  // Pages can normalize asset paths separately from Functions routing. Treat
  // encoded separators, dot segments and other spellings of the prefix alike.
  const decoded = pathname.replace(/%(?:25)*([\da-f]{2})/gi, (_, byte) => (
    String.fromCharCode(Number.parseInt(byte, 16))
  ));
  const segments = [];
  for (const segment of decoded.replaceAll("\\", "/").split("/")) {
    if (segment === "..") segments.pop();
    else if (segment && segment !== ".") segments.push(segment);
  }
  return segments[0]?.toLowerCase() === "beta";
}

function privateResponse(response) {
  const result = new Response(response.body, response);
  result.headers.set("Cache-Control", "private, no-store");
  result.headers.set("CDN-Cache-Control", "no-store");
  result.headers.set("Cloudflare-CDN-Cache-Control", "no-store");
  result.headers.set("Referrer-Policy", "no-referrer");
  result.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return result;
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const canonical = BETA_PATH.test(url.pathname);
  const normalized = hasNormalizedBetaPath(url.pathname);

  if (!canonical && !normalized && env.BETA_ONLY !== "true") return context.next();

  const allowedHosts = String(env.BETA_HOSTNAME || "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);

  if (!canonical || !normalized || env.BETA_ENABLED !== "true"
      || url.protocol !== "https:" || url.port || !allowedHosts.includes(url.hostname)
      || !CUSTOM_HOST.test(url.hostname) || /(?:^|\.)pages\.dev$/.test(url.hostname)) {
    return privateResponse(new Response("Not found", { status: 404 }));
  }

  if (!(await isInvitedBetaUser(request, env))) {
    return privateResponse(new Response("Access denied", { status: 403 }));
  }

  return privateResponse(await context.next());
}
