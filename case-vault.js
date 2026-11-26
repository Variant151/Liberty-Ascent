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

  function parseRecoveryCode(code) {
    const match = code.trim().match(/^LA1\.([a-f\d]{32})\.([A-Za-z\d_-]{43})$/u);
    if (!match) throw new Error('That recovery code is not in the expected format.');
    return { recordId: match[1], secret: base64UrlToBytes(match[2]), token: match[2] };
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
    if (!window.crypto?.subtle || !window.crypto?.getRandomValues) throw new Error('Secure browser encryption is unavailable.');
    const recordBytes = crypto.getRandomValues(new Uint8Array(16));
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const recordId = [...recordBytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const token = bytesToBase64Url(secret);
    const key = await crypto.subtle.importKey('raw', secret, { name: 'AES-GCM' }, false, ['encrypt']);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(payload)));
    const tokenHash = new Uint8Array(await crypto.subtle.digest('SHA-256', secret));
    const tokenHashHex = [...tokenHash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const saved = await request({
      action: 'create',
      recordId,
      tokenHash: tokenHashHex,
      iv: bytesToBase64Url(iv),
      ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)),
    });
    return { recoveryCode: `LA1.${recordId}.${token}`, expiresAt: saved.expiresAt };
  }

  async function load(code) {
    const { recordId, secret, token } = parseRecoveryCode(code);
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
    const { recordId, token } = parseRecoveryCode(code);
    return request({ action: 'delete', recordId, token });
  }

  window.LAFormVault = { save, load, remove };
})();
