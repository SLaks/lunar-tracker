import { describe, expect, it } from 'vitest';
import {
  CARD_TYPE,
  clampMapHeight,
  computeCardGridOptions,
  computeMasonryCardSize,
  DEFAULT_CARD_LATITUDE,
  DEFAULT_CARD_LONGITUDE,
  DEFAULT_MAP_HEIGHT_PX,
  DEFAULT_STATUS_ITEMS,
  estimateCardPixelHeight,
  formatCardConfigYaml,
  getStubCardConfig,
  hasAnyVisibleStatusItem,
  isValidLatitude,
  isValidLongitude,
  normalizeCardConfig,
  normalizeStatusLayout,
  resolveCardCoordinates,
} from './card-config';

describe('Home Assistant card configuration & Sections layout', () => {
  it('normalizes defaults when config is minimal', () => {
    const cfg = normalizeCardConfig({ type: CARD_TYPE });
    expect(cfg.type).toBe(CARD_TYPE);
    expect(cfg.header).toBe('Lunar Tracker');
    expect(cfg.map_height).toBe(DEFAULT_MAP_HEIGHT_PX);
    expect(cfg.show_status).toBe(true);
    expect(cfg.status_layout).toBe('inline');
    expect(cfg.status_items).toEqual(DEFAULT_STATUS_ITEMS);
    expect(cfg.latitude).toBeUndefined();
    expect(cfg.longitude).toBeUndefined();
  });

  it('clamps numeric map_height and preserves auto height mode', () => {
    expect(clampMapHeight('auto')).toBe('auto');
    expect(clampMapHeight(100)).toBe(200);
    expect(clampMapHeight(1200)).toBe(800);
    expect(clampMapHeight(420.6)).toBe(421);
    expect(clampMapHeight('350')).toBe(350);
    expect(clampMapHeight(undefined)).toBe(DEFAULT_MAP_HEIGHT_PX);
  });

  it('resolves coordinates with override > Home Assistant > fallback precedence', () => {
    const hass = {
      config: {
        location_name: 'My Home',
        latitude: 40.758,
        longitude: -73.9855,
      },
    };

    const overrideCfg = normalizeCardConfig({
      latitude: 51.508,
      longitude: -0.1281,
    });
    expect(resolveCardCoordinates(overrideCfg, hass)).toEqual({
      latitude: 51.508,
      longitude: -0.1281,
      source: 'override',
    });

    const hassCfg = normalizeCardConfig({});
    expect(resolveCardCoordinates(hassCfg, hass)).toEqual({
      latitude: 40.758,
      longitude: -73.9855,
      source: 'hass',
    });

    expect(resolveCardCoordinates(hassCfg, undefined)).toEqual({
      latitude: DEFAULT_CARD_LATITUDE,
      longitude: DEFAULT_CARD_LONGITUDE,
      source: 'fallback',
    });
  });

  it('ignores out-of-range latitude/longitude overrides cleanly', () => {
    const invalidCfg = normalizeCardConfig({
      latitude: 120,
      longitude: -200,
    });
    expect(invalidCfg.latitude).toBeUndefined();
    expect(invalidCfg.longitude).toBeUndefined();
  });

  it('computes HA Sections grid_options and respects explicit card-height rows', () => {
    const defaultCfg = normalizeCardConfig({
      header: 'Moon Over Home',
      map_height: 360,
      show_status: true,
      status_layout: 'inline',
    });
    const defaultGrid = computeCardGridOptions(defaultCfg);
    expect(defaultGrid.columns).toBe(12);
    expect(defaultGrid.min_columns).toBe(4);
    expect(defaultGrid.min_rows).toBe(4);
    expect(defaultGrid.max_rows).toBe(16);
    expect(defaultGrid.rows).toBeGreaterThanOrEqual(6);
    expect(defaultGrid.rows).toBeLessThanOrEqual(9);

    const customRowsCfg = normalizeCardConfig({
      map_height: 'auto',
      grid_options: {
        columns: 6,
        rows: 10,
      },
    });
    expect(computeCardGridOptions(customRowsCfg).rows).toBe(10);
    expect(computeMasonryCardSize(defaultCfg)).toBeGreaterThanOrEqual(8);
  });

  it('detects when all status items are hidden', () => {
    expect(hasAnyVisibleStatusItem(DEFAULT_STATUS_ITEMS)).toBe(true);
    expect(
      hasAnyVisibleStatusItem({
        summary: false,
        altitude: false,
        azimuth: false,
        illumination: false,
        clear_area: false,
        reframe: false,
      })
    ).toBe(false);
  });

  it('builds localized stub config from hass.config.location_name', () => {
    const stub = getStubCardConfig({
      config: { location_name: 'Observatory' },
    });
    expect(stub.header).toBe('Moon Over Observatory');
    expect(stub.type).toBe(CARD_TYPE);
  });

  it('formats valid Lovelace YAML with auto height, overrides, and grid_options', () => {
    const yaml = formatCardConfigYaml({
      type: CARD_TYPE,
      header: 'Backyard Moon',
      map_height: 'auto',
      latitude: 37.42182,
      longitude: -122.08444,
      show_status: true,
      status_layout: 'grid',
      status_items: {
        summary: true,
        altitude: true,
        azimuth: false,
        illumination: true,
        clear_area: false,
        reframe: true,
      },
      grid_options: {
        columns: 12,
        rows: 8,
      },
    });

    expect(yaml).toContain('type: custom:lunar-tracker-card');
    expect(yaml).toContain('header: "Backyard Moon"');
    expect(yaml).toContain('map_height: auto');
    expect(yaml).toContain('latitude: 37.42182');
    expect(yaml).toContain('longitude: -122.08444');
    expect(yaml).toContain('status_layout: grid');
    expect(yaml).toContain('azimuth: false');
    expect(yaml).toContain('grid_options:');
    expect(yaml).toContain('rows: 8');

    const hiddenStatusYaml = formatCardConfigYaml({
      type: CARD_TYPE,
      header: '',
      show_status: false,
    });
    expect(hiddenStatusYaml).toContain('show_status: false');
    expect(hiddenStatusYaml).not.toContain('status_items:');
  });

  it('handles null/undefined inputs, partial coordinates, exact coordinate bounds, and layout/height validation corner cases', () => {
    const fromNull = normalizeCardConfig(null);
    expect(fromNull.type).toBe(CARD_TYPE);
    expect(fromNull.header).toBe('Lunar Tracker');

    // Blank type falls back to CARD_TYPE; empty header string is preserved intentionally to hide header
    const blankFields = normalizeCardConfig({ type: '   ', header: '', status_layout: 'bogus' as never });
    expect(blankFields.type).toBe(CARD_TYPE);
    expect(blankFields.header).toBe('');
    expect(blankFields.status_layout).toBe('inline');

    // Partial coordinates (valid lat without valid lng, or vice versa) are omitted together
    expect(normalizeCardConfig({ latitude: 37.42 }).latitude).toBeUndefined();
    expect(normalizeCardConfig({ longitude: -122.08 }).longitude).toBeUndefined();
    expect(normalizeCardConfig({ latitude: 37.42, longitude: 181 }).latitude).toBeUndefined();

    // Exact bounds & non-numeric rejections
    expect(isValidLatitude(-90)).toBe(true);
    expect(isValidLatitude(90)).toBe(true);
    expect(isValidLatitude(-90.01)).toBe(false);
    expect(isValidLatitude(Number.NaN)).toBe(false);
    expect(isValidLatitude('37.42')).toBe(false);
    expect(isValidLongitude(-180)).toBe(true);
    expect(isValidLongitude(180)).toBe(true);
    expect(isValidLongitude(180.01)).toBe(false);
    expect(isValidLongitude(Number.POSITIVE_INFINITY)).toBe(false);

    // clampMapHeight edge cases
    expect(clampMapHeight('  450  ')).toBe(450);
    expect(clampMapHeight('')).toBe(DEFAULT_MAP_HEIGHT_PX);
    expect(clampMapHeight('not-a-number')).toBe(DEFAULT_MAP_HEIGHT_PX);
    expect(clampMapHeight(Number.NaN)).toBe(DEFAULT_MAP_HEIGHT_PX);
    expect(clampMapHeight(Number.POSITIVE_INFINITY)).toBe(DEFAULT_MAP_HEIGHT_PX);
    expect(clampMapHeight(-50)).toBe(200);

    // normalizeStatusLayout
    expect(normalizeStatusLayout('stacked')).toBe('stacked');
    expect(normalizeStatusLayout('grid')).toBe('grid');
    expect(normalizeStatusLayout(null)).toBe('inline');
  });

  it('estimates pixel height, grid rows clamping, masonry minimum size, stub fallbacks, and YAML escaping accurately', () => {
    const stackedWithHeader = normalizeCardConfig({
      header: 'Moon',
      map_height: 300,
      show_status: true,
      status_layout: 'stacked',
    });
    expect(estimateCardPixelHeight(stackedWithHeader)).toBe(52 + 300 + 112);

    const gridNoHeader = normalizeCardConfig({
      header: '   ',
      map_height: 'auto',
      show_status: true,
      status_layout: 'grid',
    });
    expect(estimateCardPixelHeight(gridNoHeader)).toBe(0 + 320 + 86);

    const allHiddenItems = normalizeCardConfig({
      header: '',
      map_height: 200,
      show_status: true,
      status_items: {
        summary: false,
        altitude: false,
        azimuth: false,
        illumination: false,
        clear_area: false,
        reframe: false,
      },
    });
    expect(estimateCardPixelHeight(allHiddenItems)).toBe(200);
    expect(computeMasonryCardSize(allHiddenItems)).toBe(4);

    // grid_options.rows clamped to [4, 16]; rows: 'auto' falls back to estimatedRows
    expect(computeCardGridOptions(normalizeCardConfig({ grid_options: { rows: 1 } })).rows).toBe(4);
    expect(computeCardGridOptions(normalizeCardConfig({ grid_options: { rows: 99 } })).rows).toBe(16);
    expect(computeCardGridOptions(normalizeCardConfig({ grid_options: { rows: 'auto' } })).rows).toBeGreaterThanOrEqual(4);

    // getStubCardConfig falls back to 'Lunar Tracker' when location_name is absent or blank
    expect(getStubCardConfig(undefined).header).toBe('Lunar Tracker');
    expect(getStubCardConfig({ config: { location_name: '   ' } }).header).toBe('Lunar Tracker');

    // YAML escapes quotes in header, emits empty header explicitly, and omits empty grid_options
    const quotedYaml = formatCardConfigYaml({
      type: CARD_TYPE,
      header: 'Roof "A" View',
      grid_options: {},
    });
    expect(quotedYaml).toContain('header: "Roof \\"A\\" View"');
    expect(quotedYaml).not.toContain('grid_options:');

    const emptyHeaderYaml = formatCardConfigYaml({ header: '' });
    expect(emptyHeaderYaml).toContain('header: ""');
  });
});

