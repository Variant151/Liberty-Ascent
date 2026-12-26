/**
 * Encrypts case records in the browser before they are saved.
 * The recovery code holds one random secret. It is the encryption key and must never be sent.
 * The server gets an access token made from it one way, which finds a record but cannot unlock it.
 */
(() => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function bytesToBase64Url(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }
    return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
  }

  function base64UrlToBytes(value) {
    const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  function bytesToHex(bytes) {
    return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function requireEncryption() {
    if (!window.crypto?.subtle || !window.crypto?.getRandomValues) throw new Error('Secure browser encryption is unavailable.');
  }

  async function accessTokenFor(secret) {
    const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
    const info = encoder.encode('liberty-ascent case record access v2');
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info }, material, 256));
  }

  // Codes that start with LA1 are refused: opening one would send its encryption key.
  function parseRecoveryCode(code) {
    const match = code.trim().match(/^LA2\.([a-f\d]{32})\.([A-Za-z\d_-]{43})$/u);
    if (!match) throw new Error('That recovery code is not in the expected format. Copy the whole code, starting with LA2.');
    return { recordId: match[1], secret: base64UrlToBytes(match[2]) };
  }

  async function request(body) {
    const response = await fetch('/api/case-records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'The case record service is unavailable.');
    return result;
  }

  async function save(payload) {
    requireEncryption();
    const recordBytes = crypto.getRandomValues(new Uint8Array(16));
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const recordId = bytesToHex(recordBytes);
    const key = await crypto.subtle.importKey('raw', secret, { name: 'AES-GCM' }, false, ['encrypt']);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(payload)));
    const tokenHash = new Uint8Array(await crypto.subtle.digest('SHA-256', await accessTokenFor(secret)));
    const saved = await request({
      action: 'create',
      recordId,
      tokenHash: bytesToHex(tokenHash),
      iv: bytesToBase64Url(iv),
      ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)),
    });
    return { recoveryCode: `LA2.${recordId}.${bytesToBase64Url(secret)}`, expiresAt: saved.expiresAt };
  }

  async function load(code) {
    requireEncryption();
    const { recordId, secret } = parseRecoveryCode(code);
    const token = bytesToBase64Url(await accessTokenFor(secret));
    const saved = await request({ action: 'read', recordId, token });
    const key = await crypto.subtle.importKey('raw', secret, { name: 'AES-GCM' }, false, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64UrlToBytes(saved.iv) },
      key,
      base64UrlToBytes(saved.ciphertext),
    );
    return { payload: JSON.parse(decoder.decode(plaintext)), expiresAt: saved.expiresAt };
  }

  async function remove(code) {
    requireEncryption();
    const { recordId, secret } = parseRecoveryCode(code);
    const token = bytesToBase64Url(await accessTokenFor(secret));
    return request({ action: 'delete', recordId, token });
  }

  window.LAFormVault = { save, load, remove };
})();
