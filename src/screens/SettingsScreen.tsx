import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { color, radius, space, type } from '../theme';
import { Label, PrimaryButton, Progress, Row, TextButton } from '../components/ui';
import { CONDITIONS } from '../types';
import type { Condition, ConditionMultipliers, PriceRule } from '../types';
import { prices, useStore } from '../store';
import { saveEbayCredentials, clearEbayCredentials } from '../providers/ebay';

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const multipliers = useStore((s) => s.multipliers);
  const rule = useStore((s) => s.rule);
  const saveSettings = useStore((s) => s.saveSettings);
  const syncCatalog = useStore((s) => s.syncCatalog);
  const refreshPrices = useStore((s) => s.refreshPrices);
  const syncing = useStore((s) => s.syncing);
  const progress = useStore((s) => s.syncProgress);
  const catalogEmpty = useStore((s) => s.catalogEmpty);

  const [m, setM] = useState<ConditionMultipliers>(multipliers);
  const [r, setR] = useState<PriceRule>(rule);
  const [ebayId, setEbayId] = useState('');
  const [ebaySecret, setEbaySecret] = useState('');
  const [lastPrices, setLastPrices] = useState<string>('never');

  useEffect(() => setM(multipliers), [multipliers]);
  useEffect(() => setR(rule), [rule]);
  useEffect(() => {
    void prices.lastUpdatedAt().then((d) => setLastPrices(d ? d.toLocaleString() : 'never'));
  }, [syncing]);

  const persist = async (nm: ConditionMultipliers, nr: PriceRule) => {
    setM(nm);
    setR(nr);
    await saveSettings(nm, nr);
  };

  return (
    <ScrollView style={s.wrap} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {syncing && progress ? <Progress done={progress.done} total={progress.total} /> : null}

      <View style={s.head}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={s.link}>Done</Text>
        </Pressable>
      </View>

      <Text style={s.h1}>Settings</Text>

      <View style={s.section}>
        <Label>Catalog</Label>
        <Text style={s.note}>
          {catalogEmpty
            ? 'Empty. Sync pulls all 218 Pokémon sets — do this once, on wifi.'
            : `Prices last updated ${lastPrices}.`}
        </Text>
        {syncing && progress ? (
          <Text style={s.progressText}>
            {progress.done} / {progress.total} sets
          </Text>
        ) : null}
        <PrimaryButton
          title={syncing ? 'Syncing…' : catalogEmpty ? 'Sync full catalog' : 'Re-sync full catalog'}
          onPress={syncCatalog}
          disabled={syncing}
          style={{ marginTop: space.md }}
        />
        <TextButton title="Refresh prices only (~45s)" onPress={refreshPrices} />
      </View>

      <View style={s.section}>
        <Label>Condition multipliers</Label>
        <Text style={s.note}>
          The free price data has no per-condition pricing, so the app does this math. Market price is
          effectively Near Mint; everything else is derived. Set these to match how you actually price.
        </Text>
        {CONDITIONS.map((c) => (
          <Row key={c} style={s.mrow}>
            <Text style={s.mlabel}>{c}</Text>
            <TextInput
              value={String(Math.round((m[c as Condition] ?? 0) * 100))}
              onChangeText={(t) => {
                const n = parseInt(t.replace(/[^0-9]/g, ''), 10);
                setM({ ...m, [c]: Number.isFinite(n) ? n / 100 : 0 });
              }}
              onBlur={() => persist(m, r)}
              keyboardType="number-pad"
              style={s.minput}
            />
            <Text style={s.pct}>%</Text>
          </Row>
        ))}
      </View>

      <View style={s.section}>
        <Label>Price rule</Label>
        <Text style={s.note}>Your ask = market × condition × percent, rounded, never below the floor.</Text>
        <Row style={s.mrow}>
          <Text style={s.mlabel}>Percent</Text>
          <TextInput
            value={String(Math.round(r.pct * 100))}
            onChangeText={(t) => {
              const n = parseInt(t.replace(/[^0-9]/g, ''), 10);
              setR({ ...r, pct: Number.isFinite(n) ? n / 100 : 0 });
            }}
            onBlur={() => persist(m, r)}
            keyboardType="number-pad"
            style={s.minput}
          />
          <Text style={s.pct}>%</Text>
        </Row>
        <Row style={s.mrow}>
          <Text style={s.mlabel}>Round to</Text>
          <TextInput
            value={String(r.rounding)}
            onChangeText={(t) => setR({ ...r, rounding: parseFloat(t.replace(/[^0-9.]/g, '')) || 0 })}
            onBlur={() => persist(m, r)}
            keyboardType="decimal-pad"
            style={s.minput}
          />
        </Row>
        <Row style={s.mrow}>
          <Text style={s.mlabel}>Floor</Text>
          <TextInput
            value={String(r.floor)}
            onChangeText={(t) => setR({ ...r, floor: parseFloat(t.replace(/[^0-9.]/g, '')) || 0 })}
            onBlur={() => persist(m, r)}
            keyboardType="decimal-pad"
            style={s.minput}
          />
        </Row>
      </View>

      <View style={s.section}>
        <Label>eBay (optional)</Label>
        <Text style={s.note}>
          Adds a "lowest current ask" alongside market price. Active listings only — eBay's sold-price API is
          closed to new developers. Get keys at developer.ebay.com. Stored in the device keystore.
        </Text>
        <TextInput
          value={ebayId}
          onChangeText={setEbayId}
          placeholder="Client ID"
          placeholderTextColor={color.ghost}
          autoCapitalize="none"
          style={s.input}
        />
        <TextInput
          value={ebaySecret}
          onChangeText={setEbaySecret}
          placeholder="Client Secret"
          placeholderTextColor={color.ghost}
          autoCapitalize="none"
          secureTextEntry
          style={s.input}
        />
        <PrimaryButton
          title="Save eBay keys"
          onPress={async () => {
            await saveEbayCredentials(ebayId.trim(), ebaySecret.trim());
            setEbayId('');
            setEbaySecret('');
            Alert.alert('Saved', 'eBay asks will appear on the next scan.');
          }}
          disabled={!ebayId.trim() || !ebaySecret.trim()}
          style={{ marginTop: space.md }}
        />
        <TextButton
          title="Clear eBay keys"
          onPress={async () => {
            await clearEbayCredentials();
            Alert.alert('Cleared');
          }}
        />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: color.bg },
  head: { paddingHorizontal: space.gutter, paddingTop: 18, alignItems: 'flex-end' },
  link: { ...type.body, color: color.label },
  h1: { ...type.cardName, color: color.ink, paddingHorizontal: space.gutter, paddingTop: 10 },
  section: { paddingHorizontal: space.gutter, paddingTop: space.xxl },
  note: { ...type.body, color: color.muted, marginTop: 8, lineHeight: 21 },
  progressText: { ...type.label, color: color.ink, marginTop: 8 },
  mrow: { alignItems: 'center', marginTop: space.md },
  mlabel: { ...type.body, color: color.ink, width: 92 },
  minput: {
    ...type.sectionValue,
    color: color.ink,
    backgroundColor: color.surface,
    borderRadius: radius.chip,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 90,
    textAlign: 'right',
  },
  pct: { ...type.body, color: color.muted },
  input: {
    ...type.body,
    color: color.ink,
    backgroundColor: color.surface,
    borderRadius: radius.chip,
    padding: 14,
    marginTop: space.md,
  },
});
