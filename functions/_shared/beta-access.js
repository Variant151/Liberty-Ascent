const TEAM_DOMAIN = /^https:\/\/[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.cloudflareaccess\.com$/;
const APP_AUDIENCE = /^[a-f\d]{64}$/;
const JWT_PART = /^[A-Za-z\d_-]+$/;
const KEY_CACHE_MS = 60_000;
const SIGNATURE_ALGORITHM = "RSASSA-PKCS1-v1_5";
const decoder = new TextDecoder("utf-8", { fatal: true });
const encoder = new TextEncoder();
let cachedKeys;

function decodePart(part) {
  const base64 = part.replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

async function accessKeys(issuer) {
  if (cachedKeys?.issuer === issuer && cachedKeys.expires > Date.now()) {
    return cachedKeys.keys;
  }

  const response = await fetch(`${issuer}/cdn-cgi/access/certs`, {
    // Workers supports manual redirects. Only a successful response from this URL supplies keys.
    redirect: "manual",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) return [];
  const { keys } = await response.json();
  if (!Array.isArray(keys)) return [];

  cachedKeys = { issuer, keys, expires: Date.now() + KEY_CACHE_MS };
  return keys;
}

async function hasValidAccessToken(request, issuer, audience) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!TEAM_DOMAIN.test(issuer) || !APP_AUDIENCE.test(audience) || !token || token.length > 16_384) {
    return false;
  }

  const parts = token.split(".");
  if (parts.length !== 3 || !parts.every((part) => JWT_PART.test(part))) return false;
  const [encodedHeader, encodedClaims, encodedSignature] = parts;

  try {
    const header = JSON.parse(decoder.decode(decodePart(encodedHeader)));
    const claims = JSON.parse(decoder.decode(decodePart(encodedClaims)));
    const now = Math.floor(Date.now() / 1000);

    if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid
        || header.crit !== undefined || header.b64 !== undefined
        || claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience)
        || !Number.isSafeInteger(claims.exp) || claims.exp <= now
        || !Number.isSafeInteger(claims.nbf) || claims.nbf > now
        || claims.type !== "app" || typeof claims.sub !== "string" || !claims.sub
        || typeof claims.email !== "string" || !claims.email.includes("@")) {
      return false;
    }

    const keys = await accessKeys(issuer);
    const jwk = keys.find((key) => key?.kid === header.kid && key.kty === "RSA");
    if (!jwk) return false;

    const key = await crypto.subtle.importKey(
      "jwk", jwk, { name: SIGNATURE_ALGORITHM, hash: "SHA-256" }, false, ["verify"],
    );
    return await crypto.subtle.verify(
      SIGNATURE_ALGORITHM, key, decodePart(encodedSignature), encoder.encode(`${encodedHeader}.${encodedClaims}`),
    );
  } catch {
    return false;
  }
}

export function isInvitedBetaUser(request, env) {
  return hasValidAccessToken(request, env.BETA_ACCESS_TEAM_DOMAIN, env.BETA_ACCESS_AUD);
}

// Analytics reads need their own Access application, so a beta invitation never opens the reports.
export function isAnalyticsAdmin(request, env) {
  return hasValidAccessToken(request, env.ANALYTICS_ACCESS_TEAM_DOMAIN, env.ANALYTICS_ACCESS_AUD);
}
