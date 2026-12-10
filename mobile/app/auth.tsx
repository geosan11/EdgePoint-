import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../lib/auth';
import { isSupabaseConfigured } from '../lib/supabase';

export default function AuthScreen() {
  const router = useRouter();
  const { signIn, signUp, user, signOut } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);

  const submit = async () => {
    setMessage(null);
    if (!email.includes('@') || password.length < 6) {
      setMessage({ tone: 'error', text: 'Enter a valid email and a password of at least 6 characters.' });
      return;
    }
    setBusy(true);
    if (mode === 'signin') {
      const res = await signIn(email, password);
      setBusy(false);
      if (res.error) setMessage({ tone: 'error', text: res.error });
      else router.back();
    } else {
      const res = await signUp(email, password);
      setBusy(false);
      if (res.error) setMessage({ tone: 'error', text: res.error });
      else if (res.needsConfirmation) setMessage({ tone: 'info', text: 'Check your email to confirm your account, then sign in.' });
      else router.back();
    }
  };

  if (user) {
    return (
      <View style={styles.screen}>
        <View style={styles.card}>
          <Text style={styles.title}>Signed in</Text>
          <Text style={styles.sub}>{user.email}</Text>
          <TouchableOpacity style={styles.secondary} onPress={() => signOut()}>
            <Text style={styles.secondaryText}>Sign out</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.primary} onPress={() => router.back()}>
            <Text style={styles.primaryText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.card}>
        <Text style={styles.title}>{mode === 'signin' ? 'Sign in to EdgePoint' : 'Create your account'}</Text>
        <Text style={styles.sub}>
          Sync your Watchlist across devices and unlock Pro when it launches. EdgePoint is analysis only — you can't stake here.
        </Text>
        {!isSupabaseConfigured ? (
          <Text style={styles.error}>Accounts are not configured in this build (EXPO_PUBLIC_SUPABASE_URL / ANON_KEY).</Text>
        ) : null}
        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={styles.input}
          placeholder="Password"
          placeholderTextColor="#94A3B8"
          secureTextEntry
          autoComplete={mode === 'signin' ? 'password' : 'new-password'}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
        />
        {message ? <Text style={message.tone === 'error' ? styles.error : styles.info}>{message.text}</Text> : null}
        <TouchableOpacity style={[styles.primary, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{mode === 'signin' ? 'Sign in' : 'Create account'}</Text>}
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(null); }}>
          <Text style={styles.link}>{mode === 'signin' ? 'New here? Create an account' : 'Have an account? Sign in'}</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 420, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', padding: 20, gap: 12 },
  title: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 20, color: '#0F172A' },
  sub: { fontFamily: 'HankenGrotesk_500Medium', fontSize: 13, color: '#64748B', lineHeight: 18 },
  input: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15, color: '#0F172A', minHeight: 44 },
  primary: { backgroundColor: '#059669', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontFamily: 'HankenGrotesk_700Bold', fontSize: 15 },
  secondary: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#0F172A', fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 15 },
  link: { color: '#059669', fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, textAlign: 'center', paddingVertical: 6 },
  error: { color: '#B91C1C', fontSize: 13 },
  info: { color: '#047857', fontSize: 13 },
});
