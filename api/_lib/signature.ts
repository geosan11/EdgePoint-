export type HeaderLookup =
  | Headers
  | ((name: string) => string | null | undefined);

export interface VerifyPaystackSignatureInput {
  rawBody: string;
  headers: HeaderLookup;
  webhookSecret?: string;
  secretKey: string;
  nowSeconds?: number;
}

const MAX_TIMESTAMP_DRIFT_SECONDS = 300;
const HEX_128_RE = /^[0-9a-f]{128}$/;

function readHeader(headers: HeaderLookup, name: string): string | null {
  if (typeof headers === 'function') {
    return headers(name) ?? headers(name.toLowerCase()) ?? null;
  }
  return headers.get(name);
}

function bytesToHex(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += arr[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function hmacSha512Hex(key: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message));
  return bytesToHex(sig);
}

export async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(input));
  return bytesToHex(digest);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function parseNewSignatureHeader(headerValue: string): {
  timestamp: number | null;
  v1Hexes: string[];
} {
  const parts = headerValue.split(',').map((p) => p.trim()).filter(Boolean);
  let timestamp: number | null = null;
  const v1Hexes: string[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();

    if (key === 't') {
      if (!/^\d+$/.test(val)) return { timestamp: null, v1Hexes: [] };
      const parsed = Number(val);
      if (Number.isSafeInteger(parsed)) {
        timestamp = parsed;
      }
    } else if (key === 'v1') {
      // Format: whk_<kid>:<128 lowercase hex>
      const colonIdx = val.indexOf(':');
      const hex = colonIdx >= 0 ? val.slice(colonIdx + 1) : val;
      if (colonIdx >= 0 && !val.startsWith('whk_')) continue;
      if (HEX_128_RE.test(hex)) {
        v1Hexes.push(hex);
      }
    }
  }

  return { timestamp, v1Hexes };
}

export async function verifyPaystackSignature({
  rawBody,
  headers,
  webhookSecret,
  secretKey,
  nowSeconds = Math.floor(Date.now() / 1000),
}: VerifyPaystackSignatureInput): Promise<boolean> {
  if (webhookSecret) {
    const sigHeader = readHeader(headers, 'Paystack-Signature');
    if (!sigHeader) return false;

    const { timestamp, v1Hexes } = parseNewSignatureHeader(sigHeader);
    if (timestamp === null || v1Hexes.length === 0) return false;
    if (Math.abs(nowSeconds - timestamp) > MAX_TIMESTAMP_DRIFT_SECONDS) {
      return false;
    }

    const expected = await hmacSha512Hex(webhookSecret, `${timestamp}.${rawBody}`);
    let matched = false;
    for (const candidate of v1Hexes) {
      if (constantTimeEqual(expected, candidate)) {
        matched = true;
      }
    }
    return matched;
  }

  const legacyHeader = readHeader(headers, 'x-paystack-signature');
  if (!legacyHeader || !HEX_128_RE.test(legacyHeader)) {
    return false;
  }
  const expected = await hmacSha512Hex(secretKey, rawBody);
  return constantTimeEqual(expected, legacyHeader);
}
