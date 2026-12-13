import {
  billingNotConfiguredResponse,
  getBillingConfig,
  jsonResponse,
} from '../_lib/config';
import { sha256Hex, verifyPaystackSignature } from '../_lib/signature';
import { mapPaystackEvent, type BillingRow } from '../_lib/state';
import { insertRow, selectOne, updateRows } from '../_lib/supabase';
import { finalizeTrialFromVerifiedTransaction } from '../_lib/trial';

async function findSubscriptionForEvent(
  config: ReturnType<typeof getBillingConfig> & object,
  data: any
): Promise<BillingRow | null> {
  const subCode: string | undefined =
    data?.subscription_code ?? data?.subscription?.subscription_code;
  if (subCode) {
    const bySub = await selectOne<BillingRow>(
      config,
      'billing_subscriptions',
      `paystack_subscription_code=eq.${encodeURIComponent(subCode)}`
    );
    if (bySub) return bySub;
  }

  const customerCode: string | undefined = data?.customer?.customer_code;
  if (customerCode) {
    const byCust = await selectOne<BillingRow>(
      config,
      'billing_subscriptions',
      `paystack_customer_code=eq.${encodeURIComponent(customerCode)}`
    );
    if (byCust) return byCust;
  }

  const userId: string | undefined = data?.metadata?.user_id;
  if (userId) {
    return selectOne<BillingRow>(
      config,
      'billing_subscriptions',
      `user_id=eq.${encodeURIComponent(userId)}`
    );
  }

  return null;
}

export async function POST(request: Request): Promise<Response> {
  const config = getBillingConfig();
  if (!config) return billingNotConfiguredResponse();

  const rawBody = await request.text();
  const validSig = await verifyPaystackSignature({
    rawBody,
    headers: request.headers,
    webhookSecret: config.paystackWebhookSecret,
    secretKey: config.paystackSecretKey,
  });

  if (!validSig) {
    return jsonResponse({ error: 'invalid_signature' }, 401);
  }

  let payload: { event?: string; data?: any };
  try {
    payload = JSON.parse(rawBody) as { event?: string; data?: any };
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400);
  }

  const eventId = await sha256Hex(rawBody);
  const eventName = typeof payload.event === 'string' ? payload.event : 'unknown';

  const inserted = await insertRow(config, 'billing_events', {
    id: eventId,
    event: eventName,
    payload,
  });

  if (inserted.status === 409) {
    // Only skip events that finished processing. If an earlier attempt failed, Paystack's
    // retry must be processed again, otherwise the failure would be permanent.
    const previous = await selectOne<{ processed_at: string | null }>(
      config,
      'billing_events',
      'id=eq.' + encodeURIComponent(eventId)
    );
    if (!previous || previous.processed_at) {
      return jsonResponse({ ok: true, duplicate: true }, 200);
    }
  }

  const eventFilter = `id=eq.${encodeURIComponent(eventId)}`;

  try {
    if (
      eventName === 'charge.success' &&
      payload.data?.metadata?.purpose === 'trial_card_verification' &&
      typeof payload.data?.reference === 'string'
    ) {
      await finalizeTrialFromVerifiedTransaction(payload.data.reference, config);
    } else if (payload.data) {
      const currentSub = await findSubscriptionForEvent(config, payload.data);
      if (currentSub) {
        const mapped = mapPaystackEvent(
          { event: eventName, data: payload.data },
          currentSub,
          new Date(),
          config.plans
        );
        if (mapped) {
          const { profile, ...rowPatch } = mapped;
          const nowIso = new Date().toISOString();
          await updateRows(
            config,
            'billing_subscriptions',
            `user_id=eq.${encodeURIComponent(currentSub.user_id)}`,
            { ...rowPatch, updated_at: nowIso }
          );
          await updateRows(
            config,
            'profiles',
            `id=eq.${encodeURIComponent(currentSub.user_id)}`,
            { ...profile, updated_at: nowIso }
          );
        }
      }
    }

    await updateRows(config, 'billing_events', eventFilter, {
      processed_at: new Date().toISOString(),
    });
    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    try {
      await updateRows(config, 'billing_events', eventFilter, {
        error: err instanceof Error ? err.message : 'unknown_error',
      });
    } catch {
      // Best effort error recording
    }
    return jsonResponse({ error: 'webhook_processing_failed' }, 500);
  }
}
