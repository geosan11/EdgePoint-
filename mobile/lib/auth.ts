import { create } from 'zustand';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';
import { pullWatchlist, startWatchlistSync, stopWatchlistSync } from './watchlistSync';
import { useBetStore } from '../stores/useBetStore';

interface AuthState {
  session: Session | null;
  user: User | null;
  initialized: boolean;
  init: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (email: string, password: string) => Promise<{ error?: string; needsConfirmation?: boolean }>;
  signOut: () => Promise<void>;
}

let listenerAttached = false;

/** Reads Pro status from public.profiles (kept current by billing webhooks). */
export async function refreshProFromProfile(user: User | null): Promise<boolean> {
  if (!user || !isSupabaseConfigured) {
    useBetStore.getState().setPro(false);
    return false;
  }
  const { data, error } = await supabase
    .from('profiles')
    .select('subscription_tier, subscription_status, subscription_period_end')
    .eq('id', user.id)
    .maybeSingle();
  if (error || !data) {
    useBetStore.getState().setPro(false);
    return false;
  }
  const active = data.subscription_status === 'active' || data.subscription_status === 'trialing';
  const notExpired = !data.subscription_period_end || new Date(data.subscription_period_end).getTime() > Date.now();
  const isPro = data.subscription_tier === 'edgepoint_pro' && active && notExpired;
  useBetStore.getState().setPro(isPro);
  return isPro;
}

async function onSignedIn(user: User) {
  await refreshProFromProfile(user);
  await pullWatchlist(user.id);
  startWatchlistSync(user.id);
}

export const useAuth = create<AuthState>()((set, get) => ({
  session: null,
  user: null,
  initialized: false,

  init: async () => {
    if (get().initialized || !isSupabaseConfigured) {
      set({ initialized: true });
      return;
    }
    const { data } = await supabase.auth.getSession();
    const session = data.session ?? null;
    set({ session, user: session?.user ?? null, initialized: true });
    if (session?.user) await onSignedIn(session.user);

    if (!listenerAttached) {
      listenerAttached = true;
      supabase.auth.onAuthStateChange((event, next) => {
        const prevUserId = get().user?.id;
        set({ session: next, user: next?.user ?? null });
        if (next?.user && next.user.id !== prevUserId) {
          onSignedIn(next.user).catch((e) => console.warn('post sign-in sync failed', e));
        }
        if (event === 'SIGNED_OUT') {
          stopWatchlistSync();
          useBetStore.getState().setPro(false);
        }
      });
    }
  },

  signIn: async (email, password) => {
    if (!isSupabaseConfigured) return { error: 'Accounts are not configured in this build.' };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error ? { error: error.message } : {};
  },

  signUp: async (email, password) => {
    if (!isSupabaseConfigured) return { error: 'Accounts are not configured in this build.' };
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
    if (error) return { error: error.message };
    return { needsConfirmation: !data.session };
  },

  signOut: async () => {
    stopWatchlistSync();
    await supabase.auth.signOut();
    set({ session: null, user: null });
  },
}));
