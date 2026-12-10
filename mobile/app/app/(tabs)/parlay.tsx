import React from 'react';
import { Redirect } from 'expo-router';

export default function ParlayRedirect() {
  return <Redirect href="/app/(tabs)/tracker" />;
}
