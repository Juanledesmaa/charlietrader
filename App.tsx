import React, { useEffect, useState } from 'react';
import { Platform, SafeAreaView, StatusBar, StyleSheet, View } from 'react-native';
import { color } from './src/theme';
import { ScanScreen } from './src/screens/ScanScreen';
import { ReviewScreen } from './src/screens/ReviewScreen';
import { InventoryScreen } from './src/screens/InventoryScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { useStore } from './src/store';

/**
 * Four screens in a linear flow, so a state switch beats a router.
 *
 * expo-router 57 would drag reanimated + worklets + gesture-handler back into a
 * dependency tree this project deliberately keeps free of them, and it no longer
 * wraps React Navigation, so the community answers do not apply. See
 * docs/designs/charlietrader-mvp.md.
 */
type Screen = 'scan' | 'review' | 'inventory' | 'settings';

/**
 * The status bar is translucent so the camera can run full-bleed, which means
 * Android's SafeAreaView pads nothing at the top. Non-camera screens have to
 * clear it themselves or their header collides with the clock and battery.
 */
const statusBarPad = Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 0;

export default function App() {
  const [screen, setScreen] = useState<Screen>('scan');
  const init = useStore((s) => s.init);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void init()
      .catch(() => {})
      .finally(() => setReady(true));
  }, [init]);

  if (!ready) return <View style={s.boot} />;

  const fullBleed = screen === 'scan';

  return (
    <View style={s.root}>
      <StatusBar barStyle={fullBleed ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
      {fullBleed ? (
        <ScanScreen onReview={() => setScreen('review')} onSettings={() => setScreen('settings')} />
      ) : (
        <SafeAreaView style={[s.safe, { paddingTop: statusBarPad }]}>
          {screen === 'review' && (
            <ReviewScreen onBack={() => setScreen('scan')} onInventory={() => setScreen('inventory')} />
          )}
          {screen === 'inventory' && <InventoryScreen onBack={() => setScreen('scan')} />}
          {screen === 'settings' && <SettingsScreen onBack={() => setScreen('scan')} />}
        </SafeAreaView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  safe: { flex: 1, backgroundColor: color.bg },
  boot: { flex: 1, backgroundColor: color.bg },
});
