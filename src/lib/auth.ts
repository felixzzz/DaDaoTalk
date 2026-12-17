export const AUTH_COOKIE_NAME = "dadaotalk_op";
export const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

const TOKEN_VERSION = "v1";
const encoder = new TextEncoder();

export function getOperatorPin(): string {
  return (process.env.OPERATOR_PIN ?? "").trim();
}

export function isAuthEnabled(): boolean {
  return getOperatorPin().length > 0;
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function verifyOperatorPin(inputPin: string): boolean {
  const configuredPin = getOperatorPin();
  if (!configuredPin) return true;
  return timingSafeEqualString(inputPin.trim(), configuredPin);
}

async function getHmacKey(pin: string): Promise<CryptoKey> {
  const appSecret = (process.env.APP_SECRET ?? "").trim();
  const keyMaterial = `dadaotalk:op:${TOKEN_VERSION}:${appSecret}:${pin}`;
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(keyMaterial),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

async function signPayload(payload: string, pin: string): Promise<string> {
  const key = await getHmacKey(pin);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toHex(sig);
}

export async function createAuthToken(
  ttlSeconds: number = AUTH_COOKIE_MAX_AGE
): Promise<string> {
  const pin = getOperatorPin();
  if (!pin) {
    throw new Error("OPERATOR_PIN is not configured.");
  }

  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + ttlSeconds;
  const payload = `${TOKEN_VERSION}:${iat}:${exp}`;
  const signature = await signPayload(payload, pin);
  return `${payload}.${signature}`;
}

export async function verifyAuthToken(
  token: string | undefined | null
): Promise<boolean> {
  const pin = getOperatorPin();
  if (!pin) return true;
  if (!token) return false;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) return false;

  const payload = token.slice(0, dotIdx);
  const signature = token.slice(dotIdx + 1);
  if (!payload || !signature) return false;

  const parts = payload.split(":");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return false;

  const exp = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(exp)) return false;

  const now = Math.floor(Date.now() / 1000);
  if (exp <= now) return false;

  const expectedSignature = await signPayload(payload, pin);
  return timingSafeEqualString(signature, expectedSignature);
}
