import assert from "node:assert/strict";
import test from "node:test";
import { onRequest } from "../functions/_middleware.js";

const env = {
  BETA_ENABLED: "true",
  BETA_HOSTNAME: "liberty.example",
  BETA_ACCESS_TEAM_DOMAIN: "https://beta-fixture.cloudflareaccess.com",
  BETA_ACCESS_AUD: "a".repeat(64),
};

function route(path, { url = `https://${env.BETA_HOSTNAME}`, options = {}, bindings = env, next } = {}) {
  return onRequest({
    request: new Request(`${url}${path}`, options),
    env: bindings,
    next: next ?? (() => assert.fail("The unauthenticated route reached the next handler")),
  });
}

test("stable requests retain their original response", async () => {
  const stable = new Response("stable", { headers: { "Cache-Control": "public" } });
  for (const path of ["/", "/resources", "/styles.css", "/api/interest", "/beta-notes"]) {
    assert.equal(await route(path, { bindings: {}, next: () => stable }), stable);
  }
});

test("beta-only deployments reject stable pages, assets and API writes", async () => {
  const bindings = { ...env, BETA_ONLY: "true" };
  for (const path of ["/", "/index.html", "/resources.html", "/styles.css", "/api/interest", "/beta-notes"]) {
    const response = await route(path, { bindings });
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  }
  assert.equal((await route("/api/case-records", { bindings, options: { method: "POST" } })).status, 404);
  assert.equal((await route("/beta/", { bindings })).status, 403);
});

test("entry points, assets and API writes are gated even with the beta enabled", async () => {
  const cases = [
    ["/beta", "GET"],
    ["/beta/", "GET"],
    ["/beta/resources.html", "HEAD"],
    ["/beta/forms/JD-HM-5-rev-1-26.pdf", "GET"],
    ["/beta/styles.css", "GET"],
    ["/beta/api/interest", "POST"],
    ["/beta/api/use-cases", "POST"],
    ["/beta/api/case-records", "POST"],
  ];
  for (const [path, method] of cases) {
    const disabled = await route(path, { bindings: {}, options: { method } });
    assert.equal(disabled.status, 404, path);

    const denied = await route(path, { options: { method } });
    assert.equal(denied.status, 403, path);
    assert.equal(denied.headers.get("Cache-Control"), "private, no-store");
    assert.match(denied.headers.get("X-Robots-Tag"), /noindex/);
  }
});

test("alternate hostnames and URL spellings are denied", async () => {
  for (const url of [
    "https://preview.liberty.example",
    "https://liberty.pages.dev",
    "https://hash.liberty.pages.dev",
    "http://liberty.example",
  ]) {
    assert.equal((await route("/beta/styles.css", { url })).status, 404);
  }
  const pagesAlias = "preview.liberty.pages.dev";
  assert.equal((await route("/beta/", {
    url: `https://${pagesAlias}`, bindings: { ...env, BETA_HOSTNAME: pagesAlias },
  })).status, 404);
  assert.equal((await route("/beta/", {
    url: `https://${pagesAlias}.`, bindings: { ...env, BETA_HOSTNAME: `${pagesAlias}.` },
  })).status, 404);

  for (const path of [
    "/Beta/", "/%62eta/", "/%2562eta/", "//beta/", "/%2fbeta/", "/public%2f..%2fbeta/", "/beta/%2e%2e%2fapi/interest",
  ]) {
    assert.equal((await route(path)).status, 404, path);
  }
});

test("only a current identity token signed for this beta app can reach its handler", async (t) => {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  }, true, ["sign", "verify"]);
  const jwk = { ...await crypto.subtle.exportKey("jwk", publicKey), kid: "fixture-key" };
  const unavailableIssuer = "https://unavailable-fixture.cloudflareaccess.com";
  const redirectIssuer = "https://redirect-fixture.cloudflareaccess.com";
  const fetchKeys = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "manual");
    if (url === `${unavailableIssuer}/cdn-cgi/access/certs`) throw new Error("Key service unavailable");
    if (url === `${redirectIssuer}/cdn-cgi/access/certs`) {
      return Response.redirect(`${env.BETA_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`, 302);
    }
    assert.equal(url, `${env.BETA_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    return Response.json({ keys: [jwk] });
  });
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: env.BETA_ACCESS_TEAM_DOMAIN,
    aud: [env.BETA_ACCESS_AUD],
    type: "app",
    exp: now + 600,
    nbf: now - 10,
    sub: "fictional-invited-user",
    email: "invited@example.test",
  };

  async function sign(overrides = {}, headerOverrides = {}) {
    const header = { alg: "RS256", typ: "JWT", kid: jwk.kid, ...headerOverrides };
    const unsigned = [header, { ...claims, ...overrides }]
      .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
      .join(".");
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(unsigned));
    return `${unsigned}.${Buffer.from(signature).toString("base64url")}`;
  }

  const valid = await sign();
  const accessOptions = (token) => ({ headers: { "Cf-Access-Jwt-Assertion": token } });
  const deniedTokens = [
    await sign({ exp: now }),
    await sign({ nbf: now + 600 }),
    await sign({ aud: ["b".repeat(64)] }),
    await sign({ iss: "https://other.cloudflareaccess.com" }),
    await sign({ type: "org" }),
    await sign({ sub: "", email: undefined }),
    await sign({}, { alg: "none" }),
    await sign({}, { kid: "wrong-key" }),
    `${valid.slice(0, valid.lastIndexOf(".") + 1)}aW52YWxpZA`,
    "malformed.token",
  ];

  for (const token of deniedTokens) {
    assert.equal((await route("/beta/", { options: accessOptions(token) })).status, 403);
  }
  assert.equal((await route("/beta/", { options: { headers: { Cookie: `CF_Authorization=${valid}` } } })).status, 403);
  assert.equal((await route("/beta/", { options: accessOptions(valid), bindings: { ...env, BETA_ACCESS_AUD: "" } })).status, 403);
  assert.equal((await route("/beta/", { url: "https://branch.liberty.pages.dev", options: accessOptions(valid) })).status, 404);

  for (const path of ["/beta", "/beta/styles.css", "/beta/api/interest"]) {
    const response = await route(path, {
      options: accessOptions(valid),
      next: () => new Response("from beta handler", { headers: { "Cache-Control": "public" } }),
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "from beta handler");
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(response.headers.get("CDN-Cache-Control"), "no-store");
    assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  }
  assert.equal(fetchKeys.mock.callCount(), 1);

  const outage = await route("/beta/", {
    bindings: { ...env, BETA_ACCESS_TEAM_DOMAIN: unavailableIssuer },
    options: accessOptions(await sign({ iss: unavailableIssuer })),
  });
  assert.equal(outage.status, 403);
  assert.equal(fetchKeys.mock.callCount(), 2);

  const redirect = await route("/beta/", {
    bindings: { ...env, BETA_ACCESS_TEAM_DOMAIN: redirectIssuer },
    options: accessOptions(await sign({ iss: redirectIssuer })),
  });
  assert.equal(redirect.status, 403);
  assert.equal(fetchKeys.mock.callCount(), 3);
});
