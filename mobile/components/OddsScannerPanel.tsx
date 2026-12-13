import React from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { ScanSearch, Sparkles, ArrowRight } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './reusables/card';
import { Badge } from './reusables/badge';
import { Button } from './reusables/button';
import { Text } from './reusables/text';
import { lightTokens } from '../theme/tokens';

export function OddsScannerPanel({ showTitle = true }: { showTitle?: boolean } = {}) {
  const router = useRouter();

  return (
    <ScrollView
      className="flex-1 bg-[#F5F6F8]"
      contentContainerStyle={{
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: showTitle ? 24 : 4,
        paddingBottom: 128,
      }}
    >
      <View className="w-full max-w-[560px]">
        {/* Header */}
        <View className="flex-row items-center justify-between mb-4" style={showTitle ? undefined : { display: 'none' }}>
          <View>
            <Text className="text-2xl font-extrabold text-[#111315] tracking-tight">
              Odds Scanner
            </Text>
            <Text className="text-xs text-[#6B7280] mt-0.5">
              Compare lines across the books in our feed
            </Text>
          </View>
          <Badge variant="secondary" className="bg-[#0284C7]/10 border-0 px-2.5 py-1">
            <Text className="text-xs font-semibold text-[#0284C7]">Coming soon</Text>
          </Badge>
        </View>

        {/* Placeholder Card */}
        <Card className="bg-white border-[#ECEEF1] shadow-sm mt-3 p-6 items-center text-center">
          <View className="h-16 w-16 rounded-[20px] bg-[#3A8E8C]/10 items-center justify-center mb-4">
            <ScanSearch size={32} color="#3A8E8C" strokeWidth={2} />
          </View>

          <CardTitle className="text-xl font-bold text-[#111315] text-center mb-1">
            Odds Scanner is coming soon
          </CardTitle>
          <CardDescription className="text-center text-sm text-[#475569] leading-relaxed max-w-[420px] mb-6">
            Scan every fixture for the books whose prices differ most, side by side. Until it lands, each match page already shows the multi-book Odds Matrix.
          </CardDescription>

          <View className="w-full bg-[#F5F6F8] rounded-xl p-4 border border-[#ECEEF1] mb-6">
            <View className="flex-row items-center mb-2.5">
              <Sparkles size={16} color="#3A8E8C" />
              <Text className="text-xs font-bold text-[#111315] ml-2">What it will do:</Text>
            </View>
            <Text className="text-xs text-[#6B7280] mb-1.5">• Line comparison across the books in our odds feed</Text>
            <Text className="text-xs text-[#6B7280] mb-1.5">• Fair (no-vig) price for each market, so gaps are easy to spot</Text>
            <Text className="text-xs text-[#6B7280]">• Filters for football, basketball and market type</Text>
          </View>

          <Button
            variant="default"
            className="w-full bg-[#3A8E8C] h-11 rounded-xl"
            onPress={() => router.push('/app/(tabs)/edges')}
          >
            <View className="flex-row items-center justify-center">
              <Text className="text-white font-semibold text-sm mr-2">Browse Today's Analysis</Text>
              <ArrowRight size={16} color="#FFFFFF" />
            </View>
          </Button>
        </Card>
      </View>
    </ScrollView>
  );
}
