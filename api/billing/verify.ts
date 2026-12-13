import {
  billingNotConfiguredResponse,
  getBillingConfig,
  jsonResponse,
} from '../_lib/config';
import { fetchPlan, verifyTransaction } from '../_lib/paystack';
import {
  formatBillingState,
  periodEndDate,
  type BillingRow,
} from '../_lib/state';
import {
  getUserFromRequest,
  selectOne,
  updateRows,
  upsertRow,
} from '../_lib/supabase';
import {
  finalizeTrialFromVerifiedTransaction,
  type CheckoutRow,
} from '../_lib/trial';

export async function POST(request: Request): Promise<Response> {
  const config = getBillingConfig();
  if (!config) return billingNotConfiguredResponse();

  const user = await getUserFromRequest(request, config);
  if (!user) return jsonResponse({ error: 'unauthorized' }, 401);

  let body: { reference?: unknown };
  try {
    body = (await request.json()) as { reference?: unknown };
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400);
  }

  const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
  if (!reference) {
    return jsonResponse({ error: 'missing_reference' }, 400);
  }

  const refFilter = `reference=eq.${encodeURIComponent(reference)}&user_id=eq.${encodeURIComponent(user.id)}`;
  const checkout = await selectOne<CheckoutRow>(config, 'billing_checkouts', refFilter);
  if (!checkout) {
    return jsonResponse({ error: 'checkout_not_found' }, 404);
  }

  if (checkout.purpose === 'trial') {
    const result = await finalizeTrialFromVerifiedTransaction(reference, config);
    if (result.error) {
      return jsonResponse({ error: result.error }, result.statusCode ?? 400);
    }
    return jsonResponse(formatBillingState(result.subscription));
  }

  // Paid subscription checkout verification
  if (checkout.status === 'completed') {
    const existing = await selectOne<BillingRow>(
      config,
      'billing_subscriptions',
      `user_id=eq.${encodeURIComponent(user.id)}`
    );
    return jsonResponse(formatBillingState(existing));
  }

  const claimed = await updateRows<CheckoutRow>(
    config,
    'billing_checkouts',
    `reference=eq.${encodeURIComponent(reference)}&status=eq.pending`,
    { status: 'processing', updated_at: new Date().toISOString() }
  );

  if (claimed.length === 0) {
    const current = await selectOne<BillingRow>(
      config,
      'billing_subscriptions',
      `user_id=eq.${encodeURIComponent(user.id)}`
    );
    return jsonResponse(formatBillingState(current));
  }

  const verified = await verifyTransaction(config, reference);
  const planData = await fetchPlan(config, config.plans[checkout.plan]);
  const validPaid =
    verified.status === 'success' &&
    verified.currency === 'NGN' &&
    Number(verified.amount) === Number(planData.amount) &&
    verified.metadata?.user_id === user.id;

  if (!validPaid) {
    await updateRows(config, 'billing_checkouts', `reference=eq.${encodeURIComponent(reference)}`, {
      status: 'failed',
      error: 'invalid_paid_verification',
      updated_at: new Date().toISOString(),
    });
    return jsonResponse({ error: 'invalid_paid_verification' }, 400);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const periodEndIso = periodEndDate(now, checkout.plan).toISOString();
  const auth = verified.authorization;

  const saved = await upsertRow<BillingRow>(
    config,
    'billing_subscriptions',
    {
      user_id: user.id,
      provider: 'paystack',
      plan: checkout.plan,
      status: 'active',
      paystack_customer_code: verified.customer?.customer_code ?? null,
      paystack_authorization_code: auth?.authorization_code ?? null,
      card_brand: auth?.brand ?? auth?.card_type ?? null,
      card_last4: auth?.last4 ?? null,
      current_period_end: periodEndIso,
      cancel_at_period_end: false,
      updated_at: nowIso,
    },
    'user_id'
  );

  await updateRows(config, 'profiles', `id=eq.${encodeURIComponent(user.id)}`, {
    subscription_tier: 'edgepoint_pro',
    subscription_status: 'active',
    subscription_period_end: periodEndIso,
    updated_at: nowIso,
  });

  await updateRows(config, 'billing_checkouts', `reference=eq.${encodeURIComponent(reference)}`, {
    status: 'completed',
    updated_at: new Date().toISOString(),
  });

  return jsonResponse(formatBillingState(saved));
}
