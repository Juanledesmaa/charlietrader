/**
 * Tag rendering + printing.
 *
 * MVP path: rasterize the tag offscreen with Skia, write a PNG, hand it to the
 * system share sheet. Half a day of work, zero BLE, zero permission prompts, no
 * hardware in the test loop.
 *
 * Post-MVP: a NiimbotBlePrinter implementing this same interface. The Niimbot
 * protocol is a 1-bit raster sent in chunks over GATT; @mmote/niimbluelib is
 * transport-pluggable and needs roughly a 150-LOC shim over
 * react-native-ble-manager. See docs/designs/charlietrader-mvp.md.
 *
 * Unverified: whether the official NIIMBOT app accepts an inbound share intent.
 * If it does not, this degrades to "save to Photos, open Niimbot, pick image",
 * which is still fine for an MVP.
 */

import { Skia, FontWeight } from '@shopify/react-native-skia';
import type { SkTypeface } from '@shopify/react-native-skia';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { LabelPrinter } from './types';
import type { TagSpec } from '../types';

/** 50x30mm at 203dpi (8 dots/mm) — the common Niimbot B1/B21 stock. */
export const TAG_50x30 = { widthPx: 400, heightPx: 240 };

export class ShareSheetPrinter implements LabelPrinter {
  readonly kind = 'share-sheet' as const;

  async render(tag: TagSpec): Promise<string> {
    const w = tag.widthPx || TAG_50x30.widthPx;
    const h = tag.heightPx || TAG_50x30.heightPx;

    const surface = Skia.Surface.Make(w, h);
    if (!surface) throw new Error('Skia surface allocation failed');
    const canvas = surface.getCanvas();

    const white = Skia.Paint();
    white.setColor(Skia.Color('white'));
    canvas.drawRect(Skia.XYWHRect(0, 0, w, h), white);

    const ink = Skia.Paint();
    ink.setColor(Skia.Color('black'));
    ink.setAntiAlias(true);

    const onInk = Skia.Paint();
    onInk.setColor(Skia.Color('white'));
    onInk.setAntiAlias(true);

    // Empty family name resolves to the platform default. Missing typeface is
    // survivable — Skia.Font() falls back on its own.
    const mgr = Skia.FontMgr.System();
    let bold: SkTypeface | undefined;
    let regular: SkTypeface | undefined;
    try {
      bold = mgr.matchFamilyStyle('', { weight: FontWeight.Bold });
      regular = mgr.matchFamilyStyle('', { weight: FontWeight.Normal });
    } catch {
      bold = undefined;
      regular = undefined;
    }

    const draw = (text: string, x: number, y: number, size: number, isBold = false, paint = ink) => {
      canvas.drawText(text, x, y, paint, Skia.Font(isBold ? bold : regular, size));
    };

    const pad = 14;

    // Price is the whole point. Readable across a table.
    draw(`$${tag.price.toFixed(2)}`, pad, 84, 68, true);

    // Identity, so a buyer can verify the tag matches the sleeve and you can
    // re-shelve without opening the app.
    draw(truncate(tag.name, 26), pad, 128, 25, true);
    draw(truncate(tag.setLine, 42), pad, 156, 16);

    // Condition — buyers at shows ask constantly; printing it ends that
    // conversation before it starts.
    const badgeW = 64;
    const badgeH = 32;
    const bx = pad;
    const by = h - pad - badgeH;
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(bx, by, badgeW, badgeH), 6, 6), ink);
    draw(tag.condition, bx + 12, by + 22, 19, true, onInk);

    // Internal id in text. A real QR needs an encoder dependency; this keeps the
    // tag useful today and leaves the corner free for a QR later.
    draw(`#${tag.inventoryId}`, bx + badgeW + 12, by + 22, 15);

    const bytes = surface.makeImageSnapshot().encodeToBytes();

    const dir = new Directory(Paths.cache, 'tags');
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, `tag-${tag.inventoryId}.png`);
    if (file.exists) file.delete();
    file.create();
    file.write(bytes);
    return file.uri;
  }

  async print(tag: TagSpec): Promise<void> {
    const uri = await this.render(tag);
    if (!(await Sharing.isAvailableAsync())) {
      throw new Error('Sharing is unavailable on this device');
    }
    await Sharing.shareAsync(uri, {
      mimeType: 'image/png',
      dialogTitle: `Tag for ${tag.name}`,
    });
  }
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : `${s.slice(0, n - 1)}…`;
}
