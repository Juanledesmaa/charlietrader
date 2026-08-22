import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { color, radius, space, touch, type } from '../theme';

/**
 * Shared primitives. Selection is communicated by FILL INVERSION, never by
 * outline or tint — it reads correctly at a glance and in glare. See DESIGN.md.
 */

export function Label({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[s.label, style]}>{children}</Text>;
}

export function Chip({
  text,
  selected,
  onPress,
  sub,
  flex = 1,
}: {
  text: string;
  selected: boolean;
  onPress: () => void;
  sub?: string;
  flex?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, { flex }, selected && s.chipOn]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[s.chipText, selected && s.chipTextOn]} numberOfLines={1}>
        {text}
      </Text>
      {sub ? (
        <Text style={[s.chipSub, selected && s.chipSubOn]} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function PrimaryButton({
  title,
  onPress,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[s.btn, disabled && s.btnDisabled, style]}
      accessibilityRole="button"
    >
      <Text style={s.btnText}>{title}</Text>
    </Pressable>
  );
}

export function TextButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={s.textBtn} accessibilityRole="button">
      <Text style={s.textBtnText}>{title}</Text>
    </Pressable>
  );
}

export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <View style={s.track}>
      <View style={[s.fill, { width: `${pct * 100}%` }]} />
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, style]}>{children}</View>;
}

const s = StyleSheet.create({
  label: { ...type.label, color: color.label },
  chip: {
    backgroundColor: color.surface,
    borderRadius: radius.chip,
    paddingVertical: touch.chipPadV,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: color.ink },
  chipText: { ...type.chip, color: color.muted },
  chipTextOn: { color: color.onInk },
  chipSub: { fontSize: 11, color: color.muted, marginTop: 2 },
  chipSubOn: { color: '#D8D8D8' },
  btn: {
    backgroundColor: color.ink,
    borderRadius: radius.button,
    paddingVertical: touch.buttonPadV,
    alignItems: 'center',
  },
  btnDisabled: { backgroundColor: color.surface },
  btnText: { ...type.button, color: color.onInk },
  textBtn: { paddingVertical: 14, alignItems: 'center' },
  textBtnText: { ...type.body, color: color.label },
  track: { height: 3, backgroundColor: color.rule },
  fill: { height: 3, backgroundColor: color.ink },
  row: { flexDirection: 'row', gap: space.sm },
});

export const styles = s;
