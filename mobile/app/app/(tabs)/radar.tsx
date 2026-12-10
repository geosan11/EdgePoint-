import React from 'react';
import { Redirect } from 'expo-router';

export default function RadarRedirect() {
  return <Redirect href="/app/(tabs)/insights" />;
}
