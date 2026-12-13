declare const process: { env: Record<string, string | undefined> };

export type PlanId = 'weekly' | 'annual';

export const TRIAL_DAYS = 14;
export const VERIFICATION_AMOUNT_KOBO = 5000;

export const PLAN_PERIOD_DAYS: Record<PlanId, number> = {
  weekly: 7,
  annual: 365,
};

export interface BillingConfig {
  paystackSecretKey: string;
  paystackWebhookSecret?: string;
  plans: Record<PlanId, string>;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  appUrl: string;
}

export function getBillingConfig(): BillingConfig | null {
  const env = typeof process !== 'undefined' && process.env ? process.env : {};
  const paystackSecretKey = env.PAYSTACK_SECRET_KEY?.trim();
  const paystackWebhookSecret = env.PAYSTACK_WEBHOOK_SECRET?.trim() || undefined;
  const weeklyPlan = env.PAYSTACK_PLAN_WEEKLY?.trim();
  const annualPlan = env.PAYSTACK_PLAN_ANNUAL?.trim();
  const supabaseUrl = env.SUPABASE_URL?.trim()?.replace(/\/+$/, '');
  const supabaseServiceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const appUrl = env.APP_URL?.trim()?.replace(/\/+$/, '');

  if (
    !paystackSecretKey ||
    !weeklyPlan ||
    !annualPlan ||
    !supabaseUrl ||
    !supabaseServiceRoleKey ||
    !appUrl
  ) {
    return null;
  }

  return {
    paystackSecretKey,
    paystackWebhookSecret,
    plans: {
      weekly: weeklyPlan,
      annual: annualPlan,
    },
    supabaseUrl,
    supabaseServiceRoleKey,
    appUrl,
  };
}

export function isValidPlanId(value: unknown): value is PlanId {
  return value === 'weekly' || value === 'annual';
}

export function getPlanIdByCode(
  plans: Partial<Record<PlanId, string>>,
  planCode: string | null | undefined
): PlanId | null {
  if (!planCode) return null;
  if (plans.weekly && plans.weekly === planCode) return 'weekly';
  if (plans.annual && plans.annual === planCode) return 'annual';
  return null;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function billingNotConfiguredResponse(): Response {
  return jsonResponse({ error: 'billing_not_configured' }, 503);
}
