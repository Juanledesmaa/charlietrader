/**
 * Card recognition: OCR the collector number off a full-resolution still,
 * then exact-match it against the local catalog.
 *
 * Why a still and not live video: a card is 88mm tall and ML Kit's documented
 * floor is 16x16px per character. At 1080p with the card filling 85% of frame
 * you get ~18.5 px/mm, which puts collector-number digit WIDTH below the floor;
 * 720p fails outright. A full-res still gives ~39 px/mm. Live frame processing
 * cannot read these numbers, which is also why VisionCamera / Nitro / worklets
 * are absent from this project.
 *
 * Why we filter by bounding box instead of cropping: ML Kit hands back every
 * block with coordinates, so "the bottom of the card" is a filter, not an image
 * operation. No cropping dependency needed.
 */

import { recognizeText } from 'expo-mlkit-ocr';
import { extractNumberTokens } from '../cardNumber';
import type { CardRecognizer } from './types';
import type { CardMatch, RecognitionResult } from '../types';
import type { CardCatalog } from './types';

/** Fraction of image height below which a block counts as "bottom of card". */
const BOTTOM_BAND = 0.78;

export class MlKitRecognizer implements CardRecognizer {
  constructor(private catalog: CardCatalog) {}

  async recognize(photoUri: string, imageHeight?: number): Promise<RecognitionResult> {
    const res = await recognizeText(photoUri);
    const blocks = res.blocks ?? [];

    // Prefer text near the bottom of the frame, where collector numbers live —
    // on BOTH sides, because Pokemon puts the number bottom-right but Trainer
    // cards put it bottom-left (rules text occupies the right side).
    let bottomText = '';
    if (imageHeight && imageHeight > 0) {
      bottomText = blocks
        .filter((b) => b.boundingBox && b.boundingBox.y >= imageHeight * BOTTOM_BAND)
        .map((b) => b.text)
        .join(' ');
    }

    const primary = extractNumberTokens(bottomText);
    const fallback = extractNumberTokens(res.text ?? '');
    // Bottom-band hits first, then anything else found in the frame.
    const numberTokens = [...primary, ...fallback.filter((t) => !primary.includes(t))];

    const candidates: CardMatch[] = [];
    const seenProducts = new Set<number>();

    for (const token of numberTokens) {
      if (candidates.length >= 12) break;
      const hits = await this.catalog.lookupByNumber(token);
      for (const h of hits) {
        if (seenProducts.has(h.card.productId)) continue;
        seenProducts.add(h.card.productId);
        // Bottom-band tokens are more trustworthy than stray frame text.
        candidates.push({ ...h, confidence: primary.includes(token) ? 0.9 : 0.6 });
      }
    }

    // Name lane. Built before launch, not after — it is what makes the miss
    // rate survivable. Largest block is usually the card title.
    if (candidates.length === 0) {
      const largest = blocks
        .slice()
        .sort(
          (a, b) =>
            (b.boundingBox?.width ?? 0) * (b.boundingBox?.height ?? 0) -
            (a.boundingBox?.width ?? 0) * (a.boundingBox?.height ?? 0)
        )[0];
      const guess = (largest?.text ?? res.text ?? '').split('\n')[0]?.trim();
      if (guess) {
        const byName = await this.catalog.searchByName(guess, 12);
        candidates.push(...byName);
      }
    }

    return { rawText: res.text ?? '', numberTokens, candidates };
  }
}
