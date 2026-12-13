import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { POST as startTrial } from '../../../api/billing/start-trial';
import { POST as webhook } from '../../../api/billing/webhook';

const env = (globalThis as any).process.env as Record<string, string | undefined>;
const KEYS = [
  'PAYSTACK_SECRET_KEY',
  'PAYSTACK_PLAN_WEEKLY',
  'PAYSTACK_PLAN_ANNUAL',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'APP_URL',
];

function setEnv() {
  env.PAYSTACK_SECRET_KEY = 'sk_test_x';
  env.PAYSTACK_PLAN_WEEKLY = 'PLN_w';
  env.PAYSTACK_PLAN_ANNUAL = 'PLN_a';
  env.SUPABASE_URL = 'https://x.supabase.co';
  env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  env.APP_URL = 'https://app.test';
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('billing handlers', () => {
  it('returns 503 billing_not_configured when keys are missing', async () => {
    for (const k of KEYS) delete env[k];
    const res = await startTrial(new Request('https://x/api/billing/start-trial', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'billing_not_configured' });
    const wh = await webhook(new Request('https://x/api/billing/webhook', { method: 'POST', body: '{}' }));
    assert.equal(wh.status, 503);
  });

  it('rejects a webhook with a bad signature (401) and never touches the database', async () => {
    setEnv();
    const realFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return json({});
    }) as typeof fetch;
    try {
      const res = await webhook(
        new Request('https://x/api/billing/webhook', {
          method: 'POST',
          headers: { 'x-paystack-signature': 'bad' },
          body: JSON.stringify({ event: 'charge.success', data: {} }),
        })
      );
      assert.equal(res.status, 401);
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('refuses to charge the full price when the trial is already used, unless confirmed', async () => {
    setEnv();
    const realFetch = globalThis.fetch;
    const paystackCalls: string[] = [];
    globalThis.fetch = (async (input: any) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) return json({ id: 'u1', email: 'a@b.co' });
      if (url.includes('/rest/v1/billing_subscriptions')) return json([{ user_id: 'u1', trial_used_at: '2026-12-01T00:00:00Z' }]);
      if (url.includes('paystack.co')) paystackCalls.push(url);
      return json({});
    }) as typeof fetch;
    try {
      const res = await startTrial(
        new Request('https://x/api/billing/start-trial', {
          method: 'POST',
          headers: { authorization: 'Bearer t' },
          body: JSON.stringify({ plan: 'weekly' }),
        })
      );
      assert.equal(res.status, 409);
      assert.deepEqual(await res.json(), { error: 'trial_already_used' });
      assert.equal(paystackCalls.length, 0);
    } finally {
      globalThis.fetch = realFetch;
      for (const k of KEYS) delete env[k];
    }
  });
});
