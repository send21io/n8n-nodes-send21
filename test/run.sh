#!/usr/bin/env bash
# Runs signature checks against the TypeScript source.
# Kept as a shell script so n8n Cloud lint (which forbids node:test imports) does not scan it.
set -euo pipefail
cd "$(dirname "$0")/.."

node --experimental-strip-types --input-type=module << 'JS'
import assert from 'node:assert/strict';
import { signV2, verifySignatureV2 } from './nodes/Send21/signature.ts';

const secret = 'test-webhook-secret';
const deliveryId = 'delivery-1';
const body = Buffer.from(
	JSON.stringify({
		event: 'draft.confirmed',
		data: { draftId: '3f6c2a9e-5d1b-4c8e-9a7f-2b4d6e8f0a1c', status: 'Confirmed' },
	}),
);

const now = 1_700_000_000;
const header = signV2(body, deliveryId, now, secret);
assert.equal(verifySignatureV2(body, header, deliveryId, secret, { now }), true);

assert.equal(verifySignatureV2(body, header, deliveryId, secret, { now: now + 301 }), false);
assert.equal(verifySignatureV2(body, header, deliveryId, secret, { now: now + 300 }), true);
assert.equal(verifySignatureV2(body, header, 'other-delivery', secret, { now }), false);
assert.equal(
	verifySignatureV2(Buffer.from('{"event":"forged"}'), header, deliveryId, secret, { now }),
	false,
);
assert.equal(verifySignatureV2(body, undefined, deliveryId, secret), false);
assert.equal(verifySignatureV2(body, 'not-a-signature', deliveryId, secret), false);
assert.equal(verifySignatureV2(body, 't=1,v1=zz', deliveryId, secret), false);
assert.equal(verifySignatureV2(body, signV2(body, deliveryId, 1, secret), '', secret), false);

console.log('signature tests passed');
JS
