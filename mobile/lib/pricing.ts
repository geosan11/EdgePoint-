/**
 * Centralized Pricing & Subscription Configuration for EdgePoint+
 * Display prices only; the Paystack plan amount is the source of truth.
 */

export const WEEKLY_NGN = 1500;
export const ANNUAL_NGN = 45000; // about ₦865/week, save ~42%
export const TRIAL_DAYS = 14; // card required

/**
 * Global monetization feature flag.
 * Enabled when EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY is configured.
 * While false, PaywallModal falls back to the waitlist form.
 */
export const PAYMENTS_ENABLED = Boolean(process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY);

export interface PlanConfig {
  id: 'weekly' | 'annual';
  name: string;
  price: number;
  period: string;
  badge?: string;
  savingsNote?: string;
}

export const PRICING_PLANS: PlanConfig[] = [
  {
    id: 'weekly',
    name: 'Weekly Access',
    price: WEEKLY_NGN,
    period: '/ week',
  },
  {
    id: 'annual',
    name: 'Annual Pass',
    price: ANNUAL_NGN,
    period: '/ year',
    badge: 'SAVE 42%',
    savingsNote: 'About ₦865 / week',
  },
];
