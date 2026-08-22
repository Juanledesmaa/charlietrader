import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { color, space, type } from '../theme';
import { PrimaryButton, Progress, TextButton } from '../components/ui';
import { useStore } from '../store';

/**
 * The conveyor. Snap-snap-snap at ~1s per card with no waiting — OCR resolves
 * in the background and review happens once, at the end, on a list.
 *
 * The operator's hands never stop moving to wait for a spinner. That is the
 * entire reason this screen exists in this shape.
 */
export function ScanScreen({ onReview, onSettings }: { onReview: () => void; onSettings: () => void }) {
  const [perm, requestPerm] = useCameraPermissions();
  const camRef = useRef<CameraView | null>(null);
  const [busy, setBusy] = useState(false);

  const queue = useStore((s) => s.queue);
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const enqueue = useStore((s) => s.enqueue);
  const catalogEmpty = useStore((s) => s.catalogEmpty);

  const pending = queue.filter((q) => !q.saved).length;
  const working = queue.filter((q) => q.status === 'queued' || q.status === 'recognizing').length;

  if (!perm) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={color.ink} />
      </View>
    );
  }

  if (!perm.granted) {
    return (
      <View style={[s.center, { padding: space.gutter }]}>
        <Text style={s.h1}>Camera</Text>
        <Text style={s.body}>Charlietrader needs the camera to scan cards.</Text>
        <PrimaryButton title="Grant access" onPress={requestPerm} style={{ marginTop: space.xl, alignSelf: 'stretch' }} />
      </View>
    );
  }

  const shoot = async () => {
    if (!camRef.current || busy) return;
    setBusy(true);
    try {
      // Full resolution. Collector numbers are unreadable at preview scale —
      // at 1080p the digit width falls below ML Kit's 16px floor.
      const photo = await camRef.current.takePictureAsync({ quality: 1, skipProcessing: true });
      if (photo?.uri) enqueue(photo.uri, photo.height);
    } catch {
      // A dropped frame is not worth interrupting the loop for.
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.wrap}>
      <CameraView ref={camRef} style={s.cam} facing="back" />

      <View style={s.overlay} pointerEvents="box-none">
        <View style={s.topBar}>
          <Pressable onPress={() => setMode(mode === 'bulk' ? 'single' : 'bulk')} hitSlop={12}>
            <Text style={s.mode}>{mode === 'bulk' ? 'BULK' : 'SINGLE'}</Text>
          </Pressable>
          <Pressable onPress={onSettings} hitSlop={12}>
            <Text style={s.link}>Settings</Text>
          </Pressable>
        </View>

        {catalogEmpty ? (
          <View style={s.warn}>
            <Text style={s.warnText}>Catalog is empty. Sync it in Settings before scanning.</Text>
          </View>
        ) : null}

        <View style={{ flex: 1 }} />

        <View style={s.bottom}>
          <Text style={s.counter}>
            {pending} pending{working > 0 ? ` · ${working} reading` : ''}
          </Text>
          <Pressable onPress={shoot} style={s.shutter} accessibilityLabel="Capture card">
            {busy ? <ActivityIndicator color={color.ink} /> : <View style={s.shutterInner} />}
          </Pressable>
          <TextButton title={pending > 0 ? `Review ${pending}` : 'Review'} onPress={onReview} />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  cam: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  overlay: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.bg },
  h1: { ...type.cardName, color: color.ink, marginBottom: space.md },
  body: { ...type.body, color: color.muted, textAlign: 'center' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.gutter,
    paddingTop: 52,
  },
  mode: { ...type.label, color: '#fff', letterSpacing: 2, fontWeight: '700' },
  link: { ...type.body, color: '#fff' },
  warn: { margin: space.gutter, backgroundColor: color.ink, borderRadius: 12, padding: space.md },
  warnText: { ...type.body, color: color.onInk },
  bottom: { alignItems: 'center', paddingBottom: 26, backgroundColor: 'rgba(0,0,0,0.35)', paddingTop: space.md },
  counter: { ...type.label, color: '#fff', marginBottom: space.md },
  shutter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 68, height: 68, borderRadius: 34, borderWidth: 3, borderColor: color.ink },
});
