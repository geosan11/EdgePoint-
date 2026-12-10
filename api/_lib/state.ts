import {
  PLAN_PERIOD_DAYS,
  TRIAL_DAYS,
  VERIFICATION_AMOUNT_KOBO,
  getPlanIdByCode,
  type PlanId,
} from './config';

export type BillingStatus =
  | 'pending'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'free';

export interface BillingRow {
  user_id: string;
  plan?: PlanId | null;
  status: BillingStatus;
  paystack_customer_code?: string | null;
  paystack_subscription_code?: string | null;
  paystack_email_token?: string | null;
  paystack_authorization_code?: string | null;
  card_brand?: string | null;
  card_last4?: string | null;
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  trial_used_at?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
}

export interface ProfileSyncPatch {
  subscription_tier: 'free' | 'edgepoint_pro';
  subscription_status: 'free' | 'active' | 'trialing' | 'past_due' | 'canceled';
  subscription_period_end: string | null;
}

export type MappedBillingUpdate = Partial<BillingRow> & {
  status: BillingStatus;
  profile: ProfileSyncPatch;
};

export function canStartTrial(
  existing: { trial_used_at: string | null } | null,
  cardSignatureAlreadyUsed: boolean
): { ok: true } | { ok: false; reason: 'trial_already_used' | 'card_already_used' } {
  if (existing && existing.trial_used_at) {
    return { ok: false, reason: 'trial_already_used' };
  }
  if (cardSignatureAlreadyUsed) {
    return { ok: false, reason: 'card_already_used' };
  }
  return { ok: true };
}

export function trialEndDate(now: Date): Date {
  return new Date(now.getTime() + TRIAL_DAYS * 86_400_000);
}

export function periodEndDate(now: Date, plan: PlanId, graceDays = 0): Date {
  const days = PLAN_PERIOD_DAYS[plan] + graceDays;
  return new Date(now.getTime() + days * 86_400_000);
}

export interface ClientBillingState {
  status: BillingStatus;
  plan: PlanId | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  card_brand: string | null;
  card_last4: string | null;
}

export function formatBillingState(row: BillingRow | null): ClientBillingState {
  if (!row) {
    return {
      status: 'free',
      plan: null,
      trial_ends_at: null,
      current_period_end: null,
      cancel_at_period_end: false,
      card_brand: null,
      card_last4: null,
    };
  }
  return {
    status: row.status,
    plan: row.plan ?? null,
    trial_ends_at: row.trial_ends_at ?? null,
    current_period_end: row.current_period_end ?? null,
    cancel_at_period_end: Boolean(row.cancel_at_period_end),
    card_brand: row.card_brand ?? null,
    card_last4: row.card_last4 ?? null,
  };
}

export function mapPaystackEvent(
  event: { event: string; data: any },
  current: BillingRow | null,
  now: Date,
  planMap: Partial<Record<PlanId, string>> = {}
): MappedBillingUpdate | null {
  const { event: eventName, data } = event;
  if (!data || typeof data !== 'object') return null;

  if (
    eventName === 'charge.success' &&
    data.metadata?.purpose === 'trial_card_verification'
  ) {
    return null;
  }

  if (eventName === 'subscription.create') {
    const nextPayment = data.next_payment_date || data.start || null;
    const isFuture =
      typeof nextPayment === 'string' && new Date(nextPayment).getTime() > now.getTime();
    const status: BillingStatus =
      isFuture && current?.status === 'trialing' ? 'trialing' : 'active';
    const periodEnd =
      (typeof nextPayment === 'string' ? nextPayment : null) ??
      current?.current_period_end ??
      null;

    return {
      status,
      paystack_subscription_code: data.subscription_code ?? current?.paystack_subscription_code ?? null,
      paystack_email_token: data.email_token ?? current?.paystack_email_token ?? null,
      paystack_customer_code:
        data.customer?.customer_code ?? current?.paystack_customer_code ?? null,
      current_period_end: periodEnd,
      profile: {
        subscription_tier: 'edgepoint_pro',
        subscription_status: status === 'trialing' ? 'trialing' : 'active',
        subscription_period_end: periodEnd,
      },
    };
  }

  if (eventName === 'charge.success' || eventName === 'invoice.update') {
    const isSuccess = data.status === 'success' || data.paid === true;
    const planCode: string | undefined = data.plan?.plan_code ?? data.subscription?.plan?.plan_code;
    const subCode: string | undefined = data.subscription?.subscription_code ?? data.subscription_code;
    const amount = Number(data.amount ?? 0);

    if (!isSuccess || (!planCode && !subCode) || amount <= VERIFICATION_AMOUNT_KOBO) {
      return null;
    }

    const matchedPlan = getPlanIdByCode(planMap, planCode) ?? current?.plan ?? 'weekly';
    const endIso = periodEndDate(now, matchedPlan, 1).toISOString();

    return {
      plan: matchedPlan,
      status: 'active',
      paystack_customer_code:
        data.customer?.customer_code ?? current?.paystack_customer_code ?? null,
      paystack_subscription_code: subCode ?? current?.paystack_subscription_code ?? null,
      current_period_end: endIso,
      cancel_at_period_end: false,
      profile: {
        subscription_tier: 'edgepoint_pro',
        subscription_status: 'active',
        subscription_period_end: endIso,
      },
    };
  }

  if (eventName === 'invoice.payment_failed') {
    const periodEnd = current?.current_period_end ?? null;
    return {
      status: 'past_due',
      profile: {
        subscription_tier: 'free',
        subscription_status: 'past_due',
        subscription_period_end: periodEnd,
      },
    };
  }

  if (eventName === 'subscription.not_renew') {
    const currentStatus = current?.status;
    const preservedStatus: BillingStatus =
      currentStatus === 'trialing' ||
      currentStatus === 'active' ||
      currentStatus === 'past_due' ||
      currentStatus === 'canceled'
        ? currentStatus
        : 'active';
    const periodEnd = current?.current_period_end ?? current?.trial_ends_at ?? null;
    const profileStatus: ProfileSyncPatch['subscription_status'] =
      preservedStatus === 'trialing'
        ? 'trialing'
        : preservedStatus === 'past_due'
          ? 'past_due'
          : preservedStatus === 'canceled'
            ? 'canceled'
            : 'active';

    return {
      status: preservedStatus,
      cancel_at_period_end: true,
      profile: {
        subscription_tier:
          preservedStatus === 'trialing' || preservedStatus === 'active'
            ? 'edgepoint_pro'
            : 'free',
        subscription_status: profileStatus,
        subscription_period_end: periodEnd,
      },
    };
  }

  if (eventName === 'subscription.disable') {
    const nowIso = now.toISOString();
    return {
      status: 'canceled',
      cancel_at_period_end: true,
      current_period_end: nowIso,
      profile: {
        subscription_tier: 'free',
        subscription_status: 'canceled',
        subscription_period_end: nowIso,
      },
    };
  }

  return null;
}
