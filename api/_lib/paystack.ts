import type { BillingConfig } from './config';

const PAYSTACK_BASE = 'https://api.paystack.co';

export interface PaystackInitializeParams {
  email: string;
  amount: number;
  callback_url: string;
  metadata: Record<string, unknown>;
  channels?: string[];
  reference?: string;
  plan?: string;
}

export interface PaystackInitializeData {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackAuthorization {
  authorization_code: string;
  reusable: boolean;
  signature?: string;
  brand?: string;
  card_type?: string;
  last4?: string;
}

export interface PaystackVerifyData {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  metadata?: Record<string, unknown>;
  customer?: {
    customer_code?: string;
    email?: string;
  };
  authorization?: PaystackAuthorization;
  plan?: string | { plan_code?: string };
}

export interface PaystackSubscriptionData {
  subscription_code: string;
  email_token: string;
  next_payment_date?: string;
}

export interface PaystackPlanData {
  plan_code: string;
  amount: number;
  interval: string;
  currency: string;
}

async function paystackRequest<T>(
  config: BillingConfig,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown }
): Promise<T> {
  const res = await fetch(`${PAYSTACK_BASE}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${config.paystackSecretKey}`,
      'content-type': 'application/json',
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  const payload = (await res.json()) as {
    status?: boolean;
    message?: string;
    data?: T;
  };

  if (!res.ok || !payload.status || !payload.data) {
    throw new Error(payload.message || `Paystack request failed (${res.status})`);
  }
  return payload.data;
}

export function initializeTransaction(
  config: BillingConfig,
  params: PaystackInitializeParams
): Promise<PaystackInitializeData> {
  return paystackRequest<PaystackInitializeData>(config, '/transaction/initialize', {
    method: 'POST',
    body: params,
  });
}

export function verifyTransaction(
  config: BillingConfig,
  reference: string
): Promise<PaystackVerifyData> {
  return paystackRequest<PaystackVerifyData>(
    config,
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: 'GET' }
  );
}

export function createSubscription(
  config: BillingConfig,
  params: {
    customer: string;
    plan: string;
    authorization: string;
    start_date: string;
  }
): Promise<PaystackSubscriptionData> {
  return paystackRequest<PaystackSubscriptionData>(config, '/subscription', {
    method: 'POST',
    body: params,
  });
}

export function disableSubscription(
  config: BillingConfig,
  params: { code: string; token: string }
): Promise<unknown> {
  return paystackRequest<unknown>(config, '/subscription/disable', {
    method: 'POST',
    body: params,
  });
}

export function refundTransaction(
  config: BillingConfig,
  reference: string
): Promise<unknown> {
  return paystackRequest<unknown>(config, '/refund', {
    method: 'POST',
    body: { transaction: reference },
  });
}

export function fetchPlan(
  config: BillingConfig,
  planCode: string
): Promise<PaystackPlanData> {
  return paystackRequest<PaystackPlanData>(
    config,
    `/plan/${encodeURIComponent(planCode)}`,
    { method: 'GET' }
  );
}
