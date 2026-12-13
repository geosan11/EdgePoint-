import {
  billingNotConfiguredResponse,
  getBillingConfig,
  jsonResponse,
} from '../_lib/config';
import { formatBillingState, type BillingRow } from '../_lib/state';
import { getUserFromRequest, selectOne } from '../_lib/supabase';

export async function GET(request: Request): Promise<Response> {
  const config = getBillingConfig();
  if (!config) return billingNotConfiguredResponse();

  const user = await getUserFromRequest(request, config);
  if (!user) return jsonResponse({ error: 'unauthorized' }, 401);

  const sub = await selectOne<BillingRow>(
    config,
    'billing_subscriptions',
    `user_id=eq.${encodeURIComponent(user.id)}`
  );

  return jsonResponse(formatBillingState(sub));
}
