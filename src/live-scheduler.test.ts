import { describe, expect, it } from 'vitest';
import {
  angularDistanceDeg,
  BELOW_HORIZON_REFRESH_INTERVAL_MS,
  computeEffectiveLiveIntervalMs,
  computeNextLiveRefreshDelayMs,
  DEFAULT_LIVE_REFRESH_INTERVAL_MS,
  hasTimeOverride,
  shouldAutoReframeOnLiveTick,
  shouldRecomputeVisibility,
  shouldRefreshOnResume,
} from './live-scheduler';

describe('hasTimeOverride', () => {
  it('returns false when no override is supplied', () => {
    expect(hasTimeOverride(null)).toBe(false);
    expect(hasTimeOverride(undefined)).toBe(false);
    expect(hasTimeOverride('')).toBe(false);
    expect(hasTimeOverride('   ')).toBe(false);
    expect(hasTimeOverride('not-a-date')).toBe(false);
    expect(hasTimeOverride(Number.NaN)).toBe(false);
    expect(hasTimeOverride(new Date('invalid'))).toBe(false);
  });

  it('returns true for valid explicit date overrides', () => {
    expect(hasTimeOverride(new Date('2026-12-18T23:15:00Z'))).toBe(true);
    expect(hasTimeOverride('2026-12-18T23:15:00Z')).toBe(true);
    expect(hasTimeOverride(Date.UTC(2026, 11, 18, 23, 15, 0))).toBe(true);
  });
});

describe('computeEffectiveLiveIntervalMs & computeNextLiveRefreshDelayMs', () => {
  it('disables scheduling when base interval is zero or negative', () => {
    expect(computeEffectiveLiveIntervalMs({ baseIntervalMs: 0, altitudeDeg: 25 })).toBeNull();
    expect(computeEffectiveLiveIntervalMs({ baseIntervalMs: -1000, altitudeDeg: 25 })).toBeNull();
    expect(computeNextLiveRefreshDelayMs({ baseIntervalMs: 0, altitudeDeg: 25, nowMs: 1000 })).toBeNull();
  });

  it('uses base 1-minute interval above horizon and near moonrise/moonset', () => {
    expect(
      computeEffectiveLiveIntervalMs({
        baseIntervalMs: DEFAULT_LIVE_REFRESH_INTERVAL_MS,
        altitudeDeg: 25,
      })
    ).toBe(60_000);
    expect(
      computeEffectiveLiveIntervalMs({
        baseIntervalMs: DEFAULT_LIVE_REFRESH_INTERVAL_MS,
        altitudeDeg: -1.5,
      })
    ).toBe(60_000);
  });

  it('slows polling to 5 minutes when deeply below horizon', () => {
    expect(
      computeEffectiveLiveIntervalMs({
        baseIntervalMs: DEFAULT_LIVE_REFRESH_INTERVAL_MS,
        altitudeDeg: -15,
      })
    ).toBe(BELOW_HORIZON_REFRESH_INTERVAL_MS);
  });

  it('aligns minute-multiple intervals to wall-clock boundaries without double-firing', () => {
    // 15 seconds into a minute -> 45s remaining
    expect(
      computeNextLiveRefreshDelayMs({
        baseIntervalMs: 60_000,
        altitudeDeg: 20,
        nowMs: Date.UTC(2026, 11, 7, 12, 0, 15),
      })
    ).toBe(45_000);

    // 59.5 seconds into a minute (500ms before boundary) -> wait 60.5s to avoid rapid double-fire
    expect(
      computeNextLiveRefreshDelayMs({
        baseIntervalMs: 60_000,
        altitudeDeg: 20,
        nowMs: Date.UTC(2026, 11, 7, 12, 0, 59, 500),
      })
    ).toBe(60_500);
  });

  it('preserves custom non-minute intervals directly', () => {
    expect(
      computeNextLiveRefreshDelayMs({
        baseIntervalMs: 15_000,
        altitudeDeg: 20,
        nowMs: Date.UTC(2026, 11, 7, 12, 0, 7),
      })
    ).toBe(15_000);
  });
});

describe('shouldRefreshOnResume', () => {
  it('refreshes immediately when elapsed time exceeds effective interval', () => {
    const start = Date.UTC(2026, 11, 7, 12, 0, 0);
    expect(
      shouldRefreshOnResume({
        lastUpdateMs: start,
        nowMs: start + 65_000,
        baseIntervalMs: 60_000,
        altitudeDeg: 20,
      })
    ).toBe(true);

    expect(
      shouldRefreshOnResume({
        lastUpdateMs: start,
        nowMs: start + 25_000,
        baseIntervalMs: 60_000,
        altitudeDeg: 20,
      })
    ).toBe(false);
  });

  it('respects the 5-minute below-horizon cadence when resuming', () => {
    const start = Date.UTC(2026, 11, 7, 12, 0, 0);
    expect(
      shouldRefreshOnResume({
        lastUpdateMs: start,
        nowMs: start + 2 * 60_000,
        baseIntervalMs: 60_000,
        altitudeDeg: -20,
      })
    ).toBe(false);

    expect(
      shouldRefreshOnResume({
        lastUpdateMs: start,
        nowMs: start + 5 * 60_000,
        baseIntervalMs: 60_000,
        altitudeDeg: -20,
      })
    ).toBe(true);
  });
});

describe('angularDistanceDeg, shouldRecomputeVisibility & shouldAutoReframeOnLiveTick', () => {
  it('handles azimuth wrap-around across 0°/360° accurately', () => {
    const sep = angularDistanceDeg(0, 359.5, 0, 0.5);
    expect(sep).toBeCloseTo(1.0, 5);
  });

  it('skips visibility recomputation when staying below horizon or under deadband', () => {
    expect(
      shouldRecomputeVisibility({
        lastAltDeg: -10,
        lastAziDeg: 100,
        currentAltDeg: -9.5,
        currentAziDeg: 101,
      })
    ).toBe(false);

    expect(
      shouldRecomputeVisibility({
        lastAltDeg: 25,
        lastAziDeg: 120,
        currentAltDeg: 25.01,
        currentAziDeg: 120.01,
      })
    ).toBe(false);
  });

  it('triggers visibility recomputation on horizon crossing or >= 0.05° motion', () => {
    expect(
      shouldRecomputeVisibility({
        lastAltDeg: -0.02,
        lastAziDeg: 90,
        currentAltDeg: 0.02,
        currentAziDeg: 90,
      })
    ).toBe(true);

    expect(
      shouldRecomputeVisibility({
        lastAltDeg: 25,
        lastAziDeg: 120,
        currentAltDeg: 25.15,
        currentAziDeg: 120.1,
      })
    ).toBe(true);
  });

  it('keeps camera steady for small minute-to-minute ticks and reframes on >= 3° drift or horizon crossing', () => {
    expect(
      shouldAutoReframeOnLiveTick({
        lastFramedAltDeg: 25,
        lastFramedAziDeg: 120,
        currentAltDeg: 25.2,
        currentAziDeg: 120.3,
      })
    ).toBe(false);

    expect(
      shouldAutoReframeOnLiveTick({
        lastFramedAltDeg: 25,
        lastFramedAziDeg: 120,
        currentAltDeg: 27.5,
        currentAziDeg: 123.0,
      })
    ).toBe(true);

    expect(
      shouldAutoReframeOnLiveTick({
        lastFramedAltDeg: -0.1,
        lastFramedAziDeg: 95,
        currentAltDeg: 0.1,
        currentAziDeg: 95,
      })
    ).toBe(true);
  });
});
