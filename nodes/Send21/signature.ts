import { createHmac, timingSafeEqual } from 'node:crypto';

/** Maximum age (and clock skew) of a V2 delivery, in seconds. */
export const TOLERANCE_SECONDS = 5 * 60;

const hmacHex = (secret: string, data: Buffer) =>
	createHmac('sha256', secret).update(data).digest('hex');

const safeEqualHex = (a: string, b: string): boolean => {
	try {
		const x = Buffer.from(a, 'hex');
		const y = Buffer.from(b, 'hex');
		return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
	} catch {
		return false;
	}
};

/**
 * Build an X-Send21-Signature-V2 value: "t=<timestamp>,v1=<hex>".
 * The signed payload is "<timestamp>.<delivery id>." + raw body bytes.
 */
export function signV2(
	rawBody: Buffer | string,
	deliveryId: string,
	timestamp: number | string,
	secret: string,
): string {
	const signed = Buffer.concat([
		Buffer.from(`${timestamp}.${deliveryId}.`),
		Buffer.from(rawBody),
	]);
	return `t=${timestamp},v1=${hmacHex(secret, signed)}`;
}

/**
 * Constant-time check of X-Send21-Signature-V2, including the 5-minute window.
 * A missing or malformed header returns false; it does not throw.
 *
 * Header format: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<delivery id>.<raw body>">
 */
export function verifySignatureV2(
	rawBody: Buffer | string,
	header: string | undefined,
	deliveryId: string | undefined,
	secret: string,
	{
		now = Date.now() / 1000,
		toleranceSeconds = TOLERANCE_SECONDS,
	}: { now?: number; toleranceSeconds?: number } = {},
): boolean {
	if (!secret || typeof header !== 'string' || !deliveryId) return false;
	const parts: Record<string, string> = {};
	for (const part of header.split(',')) {
		const i = part.indexOf('=');
		if (i > 0) parts[part.slice(0, i).trim()] = part.slice(i + 1).trim();
	}
	if (!/^\d+$/.test(parts.t ?? '') || !parts.v1) return false;
	const timestamp = Number(parts.t);
	if (Math.abs(now - timestamp) > toleranceSeconds) return false;
	const expected = signV2(rawBody, deliveryId, parts.t, secret).split(',v1=')[1];
	return safeEqualHex(parts.v1, expected ?? '');
}

export function headerValue(value: unknown): string | undefined {
	if (typeof value === 'string') return value;
	if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
	return undefined;
}
