import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { color, radius, space, type } from '../theme';
import { PrimaryButton, TextButton } from '../components/ui';
import { formatUsd } from '../pricing';
import { TAG_50x30 } from '../providers/labelPrinter';
import { deleteInventory, listInventory, markPrinted, printer } from '../store';
import type { InventoryItem } from '../types';

export function InventoryScreen({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setItems(await listInventory());
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const total = items.reduce((sum, i) => sum + (i.myPrice ?? 0) * (i.qty || 1), 0);

  const printTag = async (item: InventoryItem) => {
    try {
      await printer.print({
        inventoryId: item.id,
        name: item.card?.name ?? 'Card',
        setLine: `${item.card?.setName ?? ''} ${item.card?.number ?? ''}`.trim(),
        condition: item.condition,
        price: item.myPrice ?? 0,
        widthPx: TAG_50x30.widthPx,
        heightPx: TAG_50x30.heightPx,
      });
      await markPrinted(item.id);
      void load();
    } catch (e) {
      Alert.alert('Could not print', String(e));
    }
  };

  const remove = (item: InventoryItem) => {
    Alert.alert('Delete this card?', `${item.card?.name ?? 'Card'} — this cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteInventory(item.id);
          void load();
        },
      },
    ]);
  };

  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={s.link}>Scan</Text>
        </Pressable>
        <Text style={s.count}>
          {items.length} cards · ${formatUsd(total)}
        </Text>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => String(i.id)}
        refreshing={loading}
        onRefresh={load}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          loading ? null : (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>No cards yet</Text>
              <Text style={s.emptyBody}>Scan and save some.</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <View style={s.row}>
            {item.card?.imageUrl ? (
              <Image source={{ uri: item.card.imageUrl }} style={s.thumb} />
            ) : item.photoUri ? (
              <Image source={{ uri: item.photoUri }} style={s.thumb} />
            ) : (
              <View style={s.thumb} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={1}>
                {item.card?.name}
              </Text>
              <Text style={s.meta} numberOfLines={1}>
                {item.card?.setName} · {item.card?.number ?? '—'}
              </Text>
              <Text style={s.meta}>
                {item.condition} · {item.subTypeName}
                {item.printedAt ? ' · printed' : ''}
              </Text>
            </View>
            <View style={s.right}>
              <Text style={s.price}>${formatUsd(item.myPrice)}</Text>
              <Pressable onPress={() => printTag(item)} hitSlop={8}>
                <Text style={s.action}>Tag</Text>
              </Pressable>
              <Pressable onPress={() => remove(item)} hitSlop={8}>
                <Text style={[s.action, { color: color.danger }]}>Delete</Text>
              </Pressable>
            </View>
          </View>
        )}
      />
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
    paddingBottom: space.md,
  },
  link: { ...type.label, color: color.label },
  count: { ...type.label, color: color.ink, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
    paddingHorizontal: space.gutter,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: color.rule,
  },
  thumb: { width: 44, height: 61, borderRadius: 4, backgroundColor: color.surface },
  name: { ...type.body, color: color.ink, fontWeight: '700' },
  meta: { ...type.label, color: color.muted, marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 4 },
  price: { ...type.sectionValue, color: color.ink },
  action: { ...type.label, color: color.label, textDecorationLine: 'underline' },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyTitle: { ...type.cardName, color: color.ink },
  emptyBody: { ...type.body, color: color.muted, marginTop: 8 },
});
