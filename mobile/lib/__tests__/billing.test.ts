import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { verifyPaystackSignature } from '../../../api/_lib/signature';
import {
  canStartTrial,
  mapPaystackEvent,
  trialEndDate,
  type BillingRow,
} from '../../../api/_lib/state';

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
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('verifyPaystackSignature - legacy scheme', () => {
  const secretKey = 'sk_test_secret_123';
  const rawBody = JSON.stringify({ event: 'charge.success', data: { amount: 150000 } });

  it('passes with valid x-paystack-signature', async () => {
    const sig = await hmacSha512Hex(secretKey, rawBody);
    const ok = await verifyPaystackSignature({
      rawBody,
      headers: new Headers({ 'x-paystack-signature': sig }),
      secretKey,
    });
    assert.equal(ok, true);
  });

  it('fails on tampered body', async () => {
    const sig = await hmacSha512Hex(secretKey, rawBody);
    const ok = await verifyPaystackSignature({
      rawBody: rawBody + ' ',
      headers: new Headers({ 'x-paystack-signature': sig }),
      secretKey,
    });
    assert.equal(ok, false);
  });

  it('fails with wrong secret key', async () => {
    const sig = await hmacSha512Hex('sk_test_other_key', rawBody);
    const ok = await verifyPaystackSignature({
      rawBody,
      headers: new Headers({ 'x-paystack-signature': sig }),
      secretKey,
    });
    assert.equal(ok, false);
  });

  it('fails when header is missing', async () => {
    const ok = await verifyPaystackSignature({
      rawBody,
      headers: new Headers(),
      secretKey,
    });
    assert.equal(ok, false);
  });
});

describe('verifyPaystackSignature - new Paystack-Signature scheme', () => {
  const webhookSecret = 'whsec_test_webhook_secret_456';
  const secretKey = 'sk_test_secret_123';
  const rawBody = JSON.stringify({ event: 'subscription.create', data: { id: 1 } });
  const now = 1_760_000_000;

  it('passes with valid timestamp and v1 signature', async () => {
    const mac = await hmacSha512Hex(webhookSecret, `${now}.${rawBody}`);
    const header = `t=${now},v1=whk_key1:${mac}`;
    const ok = await verifyPaystackSignature({
      rawBody,
      headers: new Headers({ 'Paystack-Signature': header }),
      webhookSecret,
      secretKey,
      nowSeconds: now + 30,
    });
    assert.equal(ok, true);
  });

  it('passes when multiple v1 entries are present and the second matches', async () => {
    const mac = await hmacSha512Hex(webhookSecret, `${now}.${rawBody}`);
    const wrongMac = '0'.repeat(128);
    const header = `t=${now},v1=whk_old:${wrongMac},v1=whk_new:${mac}`;
    const ok = await verifyPaystackSignature({
      rawBody,
      headers: (name) => (name.toLowerCase() === 'paystack-signature' ? header : null),
      webhookSecret,
      secretKey,
      nowSeconds: now,
    });
    assert.equal(ok, true);
  });

  it('fails when timestamp is older than 300 seconds', async () => {
    const staleTs = now - 301;
    const mac = await hmacSha512Hex(webhookSecret, `${staleTs}.${rawBody}`);
    const header = `t=${staleTs},v1=whk_key1:${mac}`;
    const ok = await verifyPaystackSignature({
      rawBody,
      headers: new Headers({ 'Paystack-Signature': header }),
      webhookSecret,
      secretKey,
      nowSeconds: now,
    });
    assert.equal(ok, false);
  });

  it('fails on malformed hex', async () => {
    const header = `t=${now},v1=whk_key1:not-valid-hex`;
    const ok = await verifyPaystackSignature({
      rawBody,
      headers: new Headers({ 'Paystack-Signature': header }),
      webhookSecret,
      secretKey,
      nowSeconds: now,
    });
    assert.equal(ok, false);
  });
});

describe('canStartTrial & trialEndDate', () => {
  it('allows a fresh user with an unused card', () => {
    assert.deepEqual(canStartTrial(null, false), { ok: true });
    assert.deepEqual(canStartTrial({ trial_used_at: null }, false), { ok: true });
  });

  it('rejects when trial_used_at is already set', () => {
    assert.deepEqual(
      canStartTrial({ trial_used_at: '2026-12-01T00:00:00.000Z' }, false),
      { ok: false, reason: 'trial_already_used' }
    );
  });

  it('rejects when card signature was already used', () => {
    assert.deepEqual(canStartTrial(null, true), {
      ok: false,
      reason: 'card_already_used',
    });
  });

  it('computes trialEndDate as exactly 14 days later', () => {
    const start = new Date('2026-12-10T12:00:00.000Z');
    const end = trialEndDate(start);
    assert.equal(end.getTime() - start.getTime(), 14 * 24 * 60 * 60 * 1000);
    assert.equal(end.toISOString(), '2026-12-24T12:00:00.000Z');
  });
});

describe('mapPaystackEvent', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const plans = { weekly: 'PLN_weekly', annual: 'PLN_annual' };
  const baseRow: BillingRow = {
    user_id: 'user-1',
    plan: 'weekly',
    status: 'trialing',
    trial_ends_at: '2026-12-24T12:00:00.000Z',
    current_period_end: '2026-12-24T12:00:00.000Z',
    cancel_at_period_end: false,
  };

  it('maps subscription payment charge.success to active + edgepoint_pro', () => {
    const res = mapPaystackEvent(
      {
        event: 'charge.success',
        data: {
          status: 'success',
          amount: 150000,
          plan: { plan_code: 'PLN_weekly' },
          subscription: { subscription_code: 'SUB_123' },
          customer: { customer_code: 'CUS_123' },
        },
      },
      baseRow,
      now,
      plans
    );
    assert.ok(res);
    assert.equal(res.status, 'active');
    assert.equal(res.plan, 'weekly');
    assert.equal(res.profile.subscription_tier, 'edgepoint_pro');
    assert.equal(res.profile.subscription_status, 'active');
  });

  it('maps invoice.payment_failed to past_due + free', () => {
    const res = mapPaystackEvent(
      { event: 'invoice.payment_failed', data: { subscription: { subscription_code: 'SUB_123' } } },
      baseRow,
      now,
      plans
    );
    assert.ok(res);
    assert.equal(res.status, 'past_due');
    assert.equal(res.profile.subscription_tier, 'free');
    assert.equal(res.profile.subscription_status, 'past_due');
  });

  it('maps subscription.not_renew keeping access and setting cancel_at_period_end', () => {
    const res = mapPaystackEvent(
      { event: 'subscription.not_renew', data: { subscription_code: 'SUB_123' } },
      baseRow,
      now,
      plans
    );
    assert.ok(res);
    assert.equal(res.status, 'trialing');
    assert.equal(res.cancel_at_period_end, true);
    assert.equal(res.profile.subscription_tier, 'edgepoint_pro');
    assert.equal(res.profile.subscription_status, 'trialing');
    assert.equal(res.profile.subscription_period_end, baseRow.current_period_end);
  });

  it('maps subscription.disable to canceled + free', () => {
    const res = mapPaystackEvent(
      { event: 'subscription.disable', data: { subscription_code: 'SUB_123' } },
      baseRow,
      now,
      plans
    );
    assert.ok(res);
    assert.equal(res.status, 'canceled');
    assert.equal(res.profile.subscription_tier, 'free');
    assert.equal(res.profile.subscription_status, 'canceled');
  });

  it('returns null for trial verification charge.success', () => {
    const res = mapPaystackEvent(
      {
        event: 'charge.success',
        data: {
          status: 'success',
          amount: 5000,
          metadata: { purpose: 'trial_card_verification' },
        },
      },
      baseRow,
      now,
      plans
    );
    assert.equal(res, null);
  });

  it('returns null for unknown events', () => {
    const res = mapPaystackEvent(
      { event: 'transfer.success', data: { amount: 10000 } },
      baseRow,
      now,
      plans
    );
    assert.equal(res, null);
  });
});
