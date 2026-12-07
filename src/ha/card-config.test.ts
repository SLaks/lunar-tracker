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
  formatCardConfigYaml,
  getStubCardConfig,
  hasAnyVisibleStatusItem,
  normalizeCardConfig,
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
});
