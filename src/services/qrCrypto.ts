export const QR_SLOT_MS = 10_000;

export function getQrTimeSlot(nowMs = Date.now()): number {
  return Math.floor(nowMs / QR_SLOT_MS);
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function generateRandomHexSecret(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function deriveAttendanceQrToken(
  sessionId: string,
  qrSeed: string,
  nowMs = Date.now(),
): Promise<{
  payload: string;
  slot: number;
  expiresAtMs: number;
  tokenHash: string;
}> {
  const slot = getQrTimeSlot(nowMs);
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(qrSeed),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${sessionId}:${slot}`),
  );
  const signature = bytesToHex(new Uint8Array(sigBuf)).slice(0, 24);
  const payload = `SSPQR:${sessionId}:${slot}:${signature}`;
  const tokenHash = await sha256Hex(payload);

  return {
    payload,
    slot,
    expiresAtMs: (slot + 1) * QR_SLOT_MS,
    tokenHash,
  };
}

export function parseAttendanceQrPayload(
  rawPayload: string,
  nowMs = Date.now(),
): { valid: true; sessionId: string; slot: number } | { valid: false; reason: string } {
  const parts = rawPayload.trim().split(':');
  if (parts.length !== 4 || parts[0] !== 'SSPQR') {
    return { valid: false, reason: 'Unrecognized QR attendance format.' };
  }
  const [, sessionId, slotStr, providedSig] = parts;
  const slot = Number.parseInt(slotStr, 10);
  if (!sessionId || !Number.isFinite(slot) || !providedSig || providedSig.length < 16) {
    return { valid: false, reason: 'Malformed QR payload.' };
  }
  const currentSlot = getQrTimeSlot(nowMs);
  if (slot !== currentSlot && slot !== currentSlot - 1) {
    return { valid: false, reason: 'QR code has expired. Please scan the active QR on screen.' };
  }
  return { valid: true, sessionId, slot };
}
