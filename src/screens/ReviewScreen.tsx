import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { color, radius, space, type } from '../theme';
import { Chip, Label, PrimaryButton, Progress, Row, TextButton } from '../components/ui';
import { CONDITIONS } from '../types';
import type { Card, Condition } from '../types';
import { blendedEstimate, formatUsd } from '../pricing';
import { catalog, prices, useStore } from '../store';

/**
 * Batch review, one card per screen.
 *
 * Variant C ("One-Hand Kiosk") with its two mockup defects fixed: the card art
 * is back (confirming the scan matched is the whole reason a result screen
 * exists) and DMG is back in the condition row.
 */
export function ReviewScreen({ onBack, onInventory }: { onBack: () => void; onInventory: () => void }) {
  const queue = useStore((s) => s.queue);
  const mode = useStore((s) => s.mode);
  const [idx, setIdx] = useState(0);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Card[]>([]);
  const [picking, setPicking] = useState(false);
  const [variantPrices, setVariantPrices] = useState<Record<string, number | null>>({});

  const items = useMemo(() => queue.filter((q) => !q.saved), [queue]);
  const item = items[Math.min(idx, Math.max(0, items.length - 1))];

  const setSubType = useStore((s) => s.setSubType);
  const setCondition = useStore((s) => s.setCondition);
  const setMyPrice = useStore((s) => s.setMyPrice);
  const choose = useStore((s) => s.choose);
  const save = useStore((s) => s.save);
  const discard = useStore((s) => s.discard);

  // Variant chips carry their own market price so the correction is informed,
  // not a guess. A collector number identifies a product, not a printing.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!item?.card) return setVariantPrices({});
      const all = await prices.getAllPrices(item.card.productId);
      if (!alive) return;
      const map: Record<string, number | null> = {};
      for (const p of all) map[p.subTypeName] = p.market;
      setVariantPrices(map);
    })();
    return () => {
      alive = false;
    };
  }, [item?.card?.productId]);

  useEffect(() => {
    let alive = true;
    if (!search.trim()) return setResults([]);
    const t = setTimeout(async () => {
      const r = await catalog.searchByName(search, 20);
      if (alive) setResults(r.map((m) => m.card));
    }, 220);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [search]);

  if (!items.length) {
    return (
      <View style={s.empty}>
        <Text style={s.emptyTitle}>Nothing to review</Text>
        <Text style={s.emptyBody}>Scanned cards land here.</Text>
        <PrimaryButton title="Back to scanning" onPress={onBack} style={s.emptyBtn} />
        <TextButton title="View inventory" onPress={onInventory} />
      </View>
    );
  }

  const market = item.price?.market ?? null;
  const ask = item.ask?.p25 ?? null;
  const est = blendedEstimate(market, ask);

  const next = () => setIdx((i) => Math.min(i + 1, items.length - 1));

  const onSave = async () => {
    await save(item.id);
    setIdx((i) => Math.min(i, Math.max(0, items.length - 2)));
  };

  return (
    <View style={s.wrap}>
      <Progress done={idx + 1} total={items.length} />

      <View style={s.head}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={s.headLink}>Scan</Text>
        </Pressable>
        <Text style={s.count}>
          {idx + 1} / {items.length}
        </Text>
        <Pressable onPress={onInventory} hitSlop={12}>
          <Text style={s.headLink}>Inventory</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        {item.status === 'recognizing' || item.status === 'queued' ? (
          <View style={s.reading}>
            <ActivityIndicator color={color.ink} />
            <Text style={s.readingText}>Reading card…</Text>
          </View>
        ) : null}

        <View style={s.hero}>
          {item.photoUri ? <Image source={{ uri: item.photoUri }} style={s.art} resizeMode="cover" /> : null}
          <View style={s.heroText}>
            <Text style={s.name} numberOfLines={3}>
              {item.card?.name ?? (item.status === 'unmatched' ? 'Not recognized' : '…')}
            </Text>
            {item.card ? (
              <Text style={s.set}>
                {item.card.setName} · {item.card.number ?? '—'}
              </Text>
            ) : (
              <Text style={s.set}>{item.rawText ? `Read: ${item.rawText.slice(0, 60)}` : ''}</Text>
            )}
          </View>
        </View>

        {item.card ? (
          <>
            {item.variants.length > 1 ? (
              <View style={s.section}>
                <Label>Printing</Label>
                <Row style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
                  {item.variants.map((v) => (
                    <Chip
                      key={v}
                      text={v}
                      sub={variantPrices[v] != null ? `$${formatUsd(variantPrices[v])}` : '—'}
                      selected={item.subType === v}
                      onPress={() => setSubType(item.id, v)}
                    />
                  ))}
                </Row>
              </View>
            ) : null}

            <View style={s.section}>
              <Label>Market</Label>
              <Text style={s.price}>
                <Text style={s.cur}>$</Text>
                {formatUsd(market)}
              </Text>
              <Text style={s.sub}>
                eBay lowest ask <Text style={s.subStrong}>${formatUsd(ask)}</Text>
                {item.ask?.sampleN ? <Text style={s.subFaint}>  (n={item.ask.sampleN})</Text> : null}
              </Text>
              <Text style={s.sub}>
                Asks-based estimate <Text style={s.subStrong}>${formatUsd(est)}</Text>
              </Text>
            </View>

            <View style={s.section}>
              <Label>Condition</Label>
              <Row style={{ marginTop: space.sm }}>
                {CONDITIONS.map((c) => (
                  <Chip
                    key={c}
                    text={c}
                    selected={item.condition === c}
                    onPress={() => setCondition(item.id, c as Condition)}
                  />
                ))}
              </Row>
            </View>

            <View style={s.section}>
              <Label>Your price{mode === 'single' ? '' : ' (suggested)'}</Label>
              <View style={s.priceInputRow}>
                <Text style={s.curBig}>$</Text>
                <TextInput
                  value={item.myPrice != null ? String(item.myPrice) : ''}
                  onChangeText={(t) => {
                    const n = parseFloat(t.replace(/[^0-9.]/g, ''));
                    setMyPrice(item.id, Number.isFinite(n) ? n : null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={color.ghost}
                  style={s.priceInput}
                />
              </View>
            </View>
          </>
        ) : null}

        <View style={s.section}>
          <Pressable onPress={() => setPicking((p) => !p)}>
            <Text style={s.notThis}>{item.card ? 'Not this card?' : 'Find it manually'}</Text>
          </Pressable>
          {picking ? (
            <>
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Card name"
                placeholderTextColor={color.ghost}
                autoFocus
                style={s.search}
              />
              {results.map((c) => (
                <Pressable
                  key={c.productId}
                  style={s.resultRow}
                  onPress={async () => {
                    await choose(item.id, c);
                    setPicking(false);
                    setSearch('');
                  }}
                >
                  {c.imageUrl ? <Image source={{ uri: c.imageUrl }} style={s.thumb} /> : <View style={s.thumb} />}
                  <View style={{ flex: 1 }}>
                    <Text style={s.resultName} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={s.resultSet} numberOfLines={1}>
                      {c.setName} · {c.number ?? '—'}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </>
          ) : null}
        </View>
      </ScrollView>

      <View style={s.actions}>
        <PrimaryButton title="Save & Next" onPress={onSave} disabled={!item.card} />
        <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
          <TextButton title="Skip" onPress={next} />
          <TextButton title="Discard" onPress={() => discard(item.id)} />
        </Row>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: color.bg },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.gutter,
    paddingTop: 18,
  },
  headLink: { ...type.label, color: color.label },
  count: { ...type.label, color: color.label },
  scroll: { paddingBottom: 24 },
  reading: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: space.gutter, paddingTop: 16 },
  readingText: { ...type.body, color: color.muted },
  hero: { flexDirection: 'row', gap: space.lg, paddingHorizontal: space.gutter, paddingTop: 20 },
  art: { width: 92, height: 128, borderRadius: radius.art, backgroundColor: color.surface },
  heroText: { flex: 1 },
  name: { ...type.cardName, color: color.ink },
  set: { ...type.body, color: color.muted, marginTop: 10 },
  section: { paddingHorizontal: space.gutter, paddingTop: space.xxl },
  price: { ...type.priceDisplay, color: color.ink, marginTop: 6 },
  cur: { fontSize: 38, color: color.ghost, fontWeight: '600' },
  curBig: { fontSize: 28, color: color.ghost, fontWeight: '700', marginRight: 2 },
  sub: { ...type.body, color: color.muted, marginTop: 10 },
  subStrong: { color: color.ink, fontWeight: '600' },
  subFaint: { color: color.ghost },
  priceInputRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 3, borderBottomColor: color.ink, alignSelf: 'flex-start', marginTop: 4 },
  priceInput: { ...type.yourPrice, color: color.ink, minWidth: 160, paddingVertical: 4 },
  notThis: { ...type.body, color: color.label, textDecorationLine: 'underline' },
  search: {
    ...type.body,
    color: color.ink,
    backgroundColor: color.surface,
    borderRadius: radius.chip,
    padding: 14,
    marginTop: space.md,
  },
  resultRow: { flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: 10 },
  thumb: { width: 40, height: 56, borderRadius: 4, backgroundColor: color.surface },
  resultName: { ...type.body, color: color.ink, fontWeight: '600' },
  resultSet: { ...type.label, color: color.muted },
  actions: { paddingHorizontal: space.gutter, paddingBottom: 24, paddingTop: space.md, borderTopWidth: 1, borderTopColor: color.rule },
  empty: { flex: 1, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center', padding: space.gutter },
  emptyTitle: { ...type.cardName, color: color.ink },
  emptyBody: { ...type.body, color: color.muted, marginTop: 10 },
  emptyBtn: { alignSelf: 'stretch', marginTop: space.xxl },
});
