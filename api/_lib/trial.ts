import {
  VERIFICATION_AMOUNT_KOBO,
  type BillingConfig,
  type PlanId,
} from './config';
import {
  createSubscription,
  refundTransaction,
  verifyTransaction,
} from './paystack';
import {
  canStartTrial,
  trialEndDate,
  type BillingRow,
} from './state';
import {
  insertRow,
  selectOne,
  updateRows,
  upsertRow,
} from './supabase';

export interface CheckoutRow {
  reference: string;
  user_id: string;
  plan: PlanId;
  purpose: 'trial' | 'paid';
  amount_kobo: number;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'rejected';
  refund_status?: string | null;
  error?: string | null;
}

export interface FinalizeTrialResult {
  subscription: BillingRow | null;
  error?: string;
  statusCode?: number;
}

async function tryRefund(config: BillingConfig, reference: string): Promise<'refunded' | 'failed'> {
  try {
    await refundTransaction(config, reference);
    return 'refunded';
  } catch {
    return 'failed';
  }
}

export async function finalizeTrialFromVerifiedTransaction(
  reference: string,
  config: BillingConfig,
  now: Date = new Date()
): Promise<FinalizeTrialResult> {
  const refFilter = `reference=eq.${encodeURIComponent(reference)}`;
  const checkout = await selectOne<CheckoutRow>(config, 'billing_checkouts', refFilter);
  if (!checkout) {
    return { subscription: null, error: 'checkout_not_found', statusCode: 404 };
  }

  if (checkout.status === 'completed') {
    const existing = await selectOne<BillingRow>(
      config,
      'billing_subscriptions',
      `user_id=eq.${encodeURIComponent(checkout.user_id)}`
    );
    return { subscription: existing };
  }

  // Atomically claim the pending checkout so concurrent verify + webhook calls do not double-run.
  const claimed = await updateRows<CheckoutRow>(
    config,
    'billing_checkouts',
    `${refFilter}&status=eq.pending`,
    { status: 'processing', updated_at: now.toISOString() }
  );

  if (claimed.length === 0) {
    const current = await selectOne<BillingRow>(
      config,
      'billing_subscriptions',
      `user_id=eq.${encodeURIComponent(checkout.user_id)}`
    );
    return { subscription: current };
  }

  let verified;
  try {
    verified = await verifyTransaction(config, reference);
  } catch (err) {
    await updateRows(config, 'billing_checkouts', refFilter, {
      status: 'failed',
      error: err instanceof Error ? err.message : 'verify_failed',
      updated_at: new Date().toISOString(),
    });
    return { subscription: null, error: 'verification_failed', statusCode: 400 };
  }

  const auth = verified.authorization;
  const metaUserId = verified.metadata?.user_id;
  const isCharged = verified.status === 'success';
  const validVerification =
    isCharged &&
    verified.currency === 'NGN' &&
    Number(verified.amount) === VERIFICATION_AMOUNT_KOBO &&
    metaUserId === checkout.user_id &&
    Boolean(auth?.reusable) &&
    Boolean(auth?.authorization_code);

  if (!validVerification || !auth?.authorization_code) {
    const refundStatus = isCharged ? await tryRefund(config, reference) : null;
    await updateRows(config, 'billing_checkouts', refFilter, {
      status: 'failed',
      refund_status: refundStatus,
      error: 'invalid_trial_verification',
      updated_at: new Date().toISOString(),
    });
    return { subscription: null, error: 'invalid_trial_verification', statusCode: 400 };
  }

  const userFilter = `user_id=eq.${encodeURIComponent(checkout.user_id)}`;
  const existingSub = await selectOne<BillingRow>(config, 'billing_subscriptions', userFilter);

  const cardSignature = auth.signature?.trim() || null;
  let cardUsed = false;
  if (cardSignature) {
    const existingCard = await selectOne<{ signature: string }>(
      config,
      'billing_trial_cards',
      `signature=eq.${encodeURIComponent(cardSignature)}`
    );
    cardUsed = Boolean(existingCard);
  }

  const eligibility = canStartTrial(
    existingSub ? { trial_used_at: existingSub.trial_used_at ?? null } : null,
    cardUsed
  );

  if (!eligibility.ok) {
    const refundStatus = await tryRefund(config, reference);
    await updateRows(config, 'billing_checkouts', refFilter, {
      status: 'rejected',
      refund_status: refundStatus,
      error: eligibility.reason,
      updated_at: new Date().toISOString(),
    });
    return { subscription: existingSub, error: eligibility.reason, statusCode: 409 };
  }

  const customerCode = verified.customer?.customer_code || verified.customer?.email;
  if (!customerCode) {
    const refundStatus = await tryRefund(config, reference);
    await updateRows(config, 'billing_checkouts', refFilter, {
      status: 'failed',
      refund_status: refundStatus,
      error: 'missing_customer',
      updated_at: new Date().toISOString(),
    });
    return { subscription: null, error: 'missing_customer', statusCode: 400 };
  }

  const trialEnds = trialEndDate(now);
  const nowIso = now.toISOString();
  const trialEndsIso = trialEnds.toISOString();

  let subData: Awaited<ReturnType<typeof createSubscription>>;
  try {
    subData = await createSubscription(config, {
      customer: customerCode,
      plan: config.plans[checkout.plan],
      authorization: auth.authorization_code,
      start_date: trialEndsIso,
    });
  } catch (err) {
    // The card check was charged but no trial was created: refund it and fail cleanly.
    const refundStatus = await tryRefund(config, reference);
    await updateRows(config, 'billing_checkouts', refFilter, {
      status: 'failed',
      refund_status: refundStatus,
      error: err instanceof Error ? err.message : 'subscription_create_failed',
      updated_at: new Date().toISOString(),
    });
    return { subscription: null, error: 'subscription_create_failed', statusCode: 502 };
  }

  const savedSub = await upsertRow<BillingRow>(
    config,
    'billing_subscriptions',
    {
      user_id: checkout.user_id,
      provider: 'paystack',
      plan: checkout.plan,
      status: 'trialing',
      paystack_customer_code: verified.customer?.customer_code ?? null,
      paystack_subscription_code: subData.subscription_code,
      paystack_email_token: subData.email_token,
      paystack_authorization_code: auth.authorization_code,
      card_brand: auth.brand ?? auth.card_type ?? null,
      card_last4: auth.last4 ?? null,
      trial_started_at: nowIso,
      trial_ends_at: trialEndsIso,
      trial_used_at: nowIso,
      current_period_end: trialEndsIso,
      cancel_at_period_end: false,
      updated_at: nowIso,
    },
    'user_id'
  );

  if (cardSignature) {
    await insertRow(config, 'billing_trial_cards', {
      signature: cardSignature,
      user_id: checkout.user_id,
    });
  }

  await updateRows(config, 'profiles', `id=eq.${encodeURIComponent(checkout.user_id)}`, {
    subscription_tier: 'edgepoint_pro',
    subscription_status: 'trialing',
    subscription_period_end: trialEndsIso,
    updated_at: nowIso,
  });

  const refundStatus = await tryRefund(config, reference);
  await updateRows(config, 'billing_checkouts', refFilter, {
    status: 'completed',
    refund_status: refundStatus,
    updated_at: new Date().toISOString(),
  });

  return { subscription: savedSub };
}
