import {
  VERIFICATION_AMOUNT_KOBO,
  billingNotConfiguredResponse,
  getBillingConfig,
  isValidPlanId,
  jsonResponse,
} from '../_lib/config';
import { fetchPlan, initializeTransaction } from '../_lib/paystack';
import { canStartTrial, type BillingRow } from '../_lib/state';
import { getUserFromRequest, insertRow, selectOne } from '../_lib/supabase';

export async function POST(request: Request): Promise<Response> {
  const config = getBillingConfig();
  if (!config) return billingNotConfiguredResponse();

  const user = await getUserFromRequest(request, config);
  if (!user) return jsonResponse({ error: 'unauthorized' }, 401);

  let body: { plan?: unknown; confirm_paid?: unknown };
  try {
    body = (await request.json()) as { plan?: unknown; confirm_paid?: unknown };
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400);
  }

  if (!isValidPlanId(body.plan)) {
    return jsonResponse({ error: 'invalid_plan' }, 400);
  }
  const plan = body.plan;

  const existingSub = await selectOne<BillingRow>(
    config,
    'billing_subscriptions',
    `user_id=eq.${encodeURIComponent(user.id)}`
  );

  const trialCheck = canStartTrial(
    existingSub ? { trial_used_at: existingSub.trial_used_at ?? null } : null,
    false
  );

  const reference = `ep_${globalThis.crypto.randomUUID()}`;
  const callbackUrl = `${config.appUrl}/billing/return`;

  if (!trialCheck.ok && body.confirm_paid !== true) {
    // This user (or card) already had a free trial. Never charge the full price without an explicit yes.
    return jsonResponse({ error: 'trial_already_used' }, 409);
  }

  if (!trialCheck.ok) {
    const planCode = config.plans[plan];
    const planData = await fetchPlan(config, planCode);
    const amountKobo = Number(planData.amount);

    const init = await initializeTransaction(config, {
      email: user.email,
      amount: amountKobo,
      plan: planCode,
      callback_url: callbackUrl,
      channels: ['card'],
      reference,
      metadata: {
        user_id: user.id,
        plan,
        purpose: 'paid_subscription',
      },
    });

    await insertRow(config, 'billing_checkouts', {
      reference,
      user_id: user.id,
      plan,
      purpose: 'paid',
      amount_kobo: amountKobo,
      status: 'pending',
    });

    return jsonResponse({
      mode: 'paid',
      authorization_url: init.authorization_url,
      reference: init.reference || reference,
    });
  }

  const init = await initializeTransaction(config, {
    email: user.email,
    amount: VERIFICATION_AMOUNT_KOBO,
    callback_url: callbackUrl,
    channels: ['card'],
    reference,
    metadata: {
      user_id: user.id,
      plan,
      purpose: 'trial_card_verification',
    },
  });

  await insertRow(config, 'billing_checkouts', {
    reference,
    user_id: user.id,
    plan,
    purpose: 'trial',
    amount_kobo: VERIFICATION_AMOUNT_KOBO,
    status: 'pending',
  });

  return jsonResponse({
    mode: 'trial',
    authorization_url: init.authorization_url,
    reference: init.reference || reference,
  });
}
