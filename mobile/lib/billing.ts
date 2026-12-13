import { Linking, Platform } from 'react-native';
import { useAuth } from './auth';
import { supabase } from './supabase';

export type PlanId = 'weekly' | 'annual';

export type BillingStatus =
  | 'pending'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'free';

export interface BillingState {
  status: BillingStatus;
  plan: PlanId | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  card_brand: string | null;
  card_last4: string | null;
}

export interface StartTrialResponse {
  mode: 'trial' | 'paid';
  authorization_url: string;
  reference: string;
}

const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || '').replace(/\/+$/, '');

async function getAccessToken(): Promise<string> {
  const fromStore = useAuth.getState().session?.access_token;
  if (fromStore) return fromStore;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Please sign in to continue.');
  }
  return token;
}

export const TRIAL_ALREADY_USED = 'trial_already_used';

export function friendlyBillingError(code?: string): string {
  switch (code) {
    case 'billing_not_configured':
      return 'Payments are not switched on for this site yet. Nothing was charged.';
    case 'unauthorized':
      return 'Please sign in again to continue.';
    case 'trial_already_used':
      return 'You have already used your free trial. Your card check was refunded.';
    case 'card_already_used':
      return 'This card has already been used for a free trial. Nothing was charged.';
    case 'subscription_create_failed':
      return 'We could not start your trial. Your card check was refunded. Please try again.';
    default:
      return code || '';
  }
}

async function billingFetch<T>(
  path: string,
  options: { method: 'GET' | 'POST'; body?: unknown }
): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(`${apiBase}${path}`, {
    method: options.method,
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (path === '/api/billing/start-trial' && payload.error === 'trial_already_used') {
      throw new Error(TRIAL_ALREADY_USED);
    }
    throw new Error(friendlyBillingError(payload.error) || `Billing request failed (${res.status})`);
  }
  return payload;
}

export async function startTrial(plan: PlanId, confirmPaid = false): Promise<StartTrialResponse> {
  const data = await billingFetch<StartTrialResponse>('/api/billing/start-trial', {
    method: 'POST',
    body: confirmPaid ? { plan, confirm_paid: true } : { plan },
  });

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.assign(data.authorization_url);
  } else {
    await Linking.openURL(data.authorization_url);
  }

  return data;
}

export function verifyCheckout(reference: string): Promise<BillingState> {
  return billingFetch<BillingState>('/api/billing/verify', {
    method: 'POST',
    body: { reference },
  });
}

export function cancelSubscription(): Promise<BillingState> {
  return billingFetch<BillingState>('/api/billing/cancel', {
    method: 'POST',
  });
}

export function getBillingStatus(): Promise<BillingState> {
  return billingFetch<BillingState>('/api/billing/status', {
    method: 'GET',
  });
}
