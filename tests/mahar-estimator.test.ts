import { describe, expect, it } from 'vitest';
import { estimateJacks, volumeDiscountPct } from '@/lib/mahar';
import { parseSpecNumber } from '@/lib/text';
import { PRODUCTS } from '@/data/mahar/catalog';

describe('parseSpecNumber', () => {
  it('reads the Persian display values the catalog is seeded with', () => {
    expect(parseSpecNumber('۱٫۵')).toBe(1.5);
    expect(parseSpecNumber('۳۰۰')).toBe(300);
    expect(parseSpecNumber('٢٫٥')).toBe(2.5);
    expect(parseSpecNumber('1.8')).toBe(1.8);
  });

  it('returns NaN for placeholders instead of a silent zero', () => {
    expect(Number.isNaN(parseSpecNumber('—'))).toBe(true);
    expect(Number.isNaN(parseSpecNumber('قابل تنظیم'))).toBe(true);
    expect(Number.isNaN(parseSpecNumber(''))).toBe(true);
    expect(Number.isNaN(parseSpecNumber(undefined))).toBe(true);
  });
});

/**
 * The estimator is the tool buyers size a slab with, so its arithmetic is a
 * business contract: grid coverage, rounding to shipping lots, and load per jack.
 */
describe('estimateJacks', () => {
  it('covers the slab with spacing² grids and rounds up to full tens', () => {
    const r = estimateJacks({ areaM2: 1200, spacingCm: 80, floors: 4, jackHeightCm: 300, slabLoadTons: 1.2 });
    // An 80×80 grid covers 0.64 m², so 1200 m² needs 1875 jacks per floor; ×4 = 7500.
    expect(r.perFloor).toBe(1875);
    expect(r.total).toBe(7500);
    expect(r.roundTo).toBe(10);
  });

  it('never under-counts a partial grid cell', () => {
    const exact = estimateJacks({ areaM2: 100, spacingCm: 100, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    expect(exact.perFloor).toBe(100);
    expect(exact.total).toBe(100);
    // 101 m² at 0.64 m² per jack is 157.8125 → 158 jacks, shipped as 160.
    const odd = estimateJacks({ areaM2: 101, spacingCm: 80, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    expect(odd.perFloor).toBe(158);
    expect(odd.total).toBe(160);
  });

  it('clamps absurd spacing so a typo cannot collapse the estimate', () => {
    const low = estimateJacks({ areaM2: 400, spacingCm: 10, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    const clamped = estimateJacks({ areaM2: 400, spacingCm: 40, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    expect(low.perFloor).toBe(clamped.perFloor);
    const high = estimateJacks({ areaM2: 400, spacingCm: 900, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    const ceiling = estimateJacks({ areaM2: 400, spacingCm: 150, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    expect(high.perFloor).toBe(ceiling.perFloor);
  });

  it('reports load per jack as slab load times grid area', () => {
    const r = estimateJacks({ areaM2: 500, spacingCm: 80, floors: 1, jackHeightCm: 300, slabLoadTons: 1.5 });
    expect(r.loadPerJackTons).toBeCloseTo(Number((1.5 * 0.64).toFixed(2)), 2);
  });

  it('marks an unsafe configuration and still returns numbers for the conversation', () => {
    const heavy = estimateJacks({ areaM2: 400, spacingCm: 150, floors: 1, jackHeightCm: 300, slabLoadTons: 6 });
    expect(heavy.loadPerJackTons).toBeGreaterThan(13);
    expect(heavy.safe).toBe(false);
    expect(heavy.note.length).toBeGreaterThan(0);
  });

  it('recommends an active ceiling jack whose capacity covers the load', () => {
    const r = estimateJacks({ areaM2: 300, spacingCm: 80, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    const chosen = PRODUCTS.find((p) => p.code === r.recommendedCode);
    expect(chosen).toBeDefined();
    expect(chosen?.catId).toBe(0);
    expect(parseSpecNumber(chosen?.loadTons)).toBeGreaterThanOrEqual(r.loadPerJackTons);
    expect(r.safe).toBe(true);
    expect(r.alternatives.every((code) => PRODUCTS.some((p) => p.code === code && p.catId === 0))).toBe(true);
  });

  it('ranks a priced model above the price-on-request one', () => {
    const r = estimateJacks({ areaM2: 300, spacingCm: 80, floors: 1, jackHeightCm: 300, slabLoadTons: 1 });
    const chosen = PRODUCTS.find((p) => p.code === r.recommendedCode);
    expect(chosen?.price).toBeGreaterThan(0);
  });

  it('respects the requested working height when it can', () => {
    const r = estimateJacks({ areaM2: 300, spacingCm: 60, floors: 1, jackHeightCm: 380, slabLoadTons: 1 });
    const chosen = PRODUCTS.find((p) => p.code === r.recommendedCode);
    const reach = parseSpecNumber(chosen?.maxHeightCm);
    expect(Number.isFinite(reach) ? reach >= 380 : true).toBe(true);
  });

  it('derives formwork area and soldier count from the same inputs', () => {
    const r = estimateJacks({ areaM2: 600, spacingCm: 80, floors: 2, jackHeightCm: 300, slabLoadTons: 1.2 });
    expect(r.formworkM2).toBeGreaterThan(0);
    expect(r.soldiers).toBeGreaterThan(0);
  });

  it('treats empty input as a single small floor rather than dividing by zero', () => {
    const r = estimateJacks({ areaM2: 0, spacingCm: 0, floors: 0, jackHeightCm: 0, slabLoadTons: 0 });
    expect(Number.isFinite(r.total)).toBe(true);
    expect(r.total).toBeGreaterThan(0);
  });
});

describe('volumeDiscountPct', () => {
  it('follows the published ladder', () => {
    expect(volumeDiscountPct(99)).toBe(0);
    expect(volumeDiscountPct(100)).toBe(3);
    expect(volumeDiscountPct(299)).toBe(3);
    expect(volumeDiscountPct(300)).toBe(5);
    expect(volumeDiscountPct(499)).toBe(5);
    expect(volumeDiscountPct(500)).toBe(8);
  });
});
