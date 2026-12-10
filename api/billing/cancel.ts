import {
  billingNotConfiguredResponse,
  getBillingConfig,
  jsonResponse,
} from '../_lib/config';
import { disableSubscription } from '../_lib/paystack';
import { formatBillingState, type BillingRow } from '../_lib/state';
import { getUserFromRequest, selectOne, updateRows } from '../_lib/supabase';

export async function POST(request: Request): Promise<Response> {
  const config = getBillingConfig();
  if (!config) return billingNotConfiguredResponse();

  const user = await getUserFromRequest(request, config);
  if (!user) return jsonResponse({ error: 'unauthorized' }, 401);

  const userFilter = `user_id=eq.${encodeURIComponent(user.id)}`;
  const sub = await selectOne<BillingRow>(config, 'billing_subscriptions', userFilter);

  if (!sub || !sub.paystack_subscription_code || !sub.paystack_email_token) {
    return jsonResponse({ error: 'subscription_not_found' }, 404);
  }

  if (sub.cancel_at_period_end) {
    return jsonResponse(formatBillingState(sub));
  }

  await disableSubscription(config, {
    code: sub.paystack_subscription_code,
    token: sub.paystack_email_token,
  });

  const updated = await updateRows<BillingRow>(config, 'billing_subscriptions', userFilter, {
    cancel_at_period_end: true,
    updated_at: new Date().toISOString(),
  });

  return jsonResponse(formatBillingState(updated[0] ?? { ...sub, cancel_at_period_end: true }));
}
