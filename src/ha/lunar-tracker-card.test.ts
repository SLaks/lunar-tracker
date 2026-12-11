// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

const mockState = {
  shouldFailNextImport: false,
};

vi.mock('../lunar-map', () => {
  if (mockState.shouldFailNextImport) {
    mockState.shouldFailNextImport = false;
    throw new Error('Network chunk load failed');
  }
  return {
    DEFAULT_LATITUDE: 37.42182,
    DEFAULT_LONGITUDE: -122.08444,
  };
});

import './index';
import { CARD_TYPE } from './card-config';
import type { LunarTrackerCard } from './lunar-tracker-card';
import type { LunarTrackerCardEditor } from './lunar-tracker-card-editor';
import type { LunarMapStatus } from '../lunar-map';

function makeStatus(overrides: Partial<LunarMapStatus> = {}): LunarMapStatus {
  return {
    latitude: 40.758,
    longitude: -73.9855,
    altitudeDeg: 28.4,
    azimuthDeg: 182.1,
    illuminationPct: 64,
    isBelowHorizon: false,
    isObstructed: false,
    firstHitDistanceMeters: null,
    unobstructedCellCount: 0,
    statusText: 'Moon is above horizon (clear view)',
    effectiveDate: new Date('2026-11-15T22:00:00Z'),
    lastComputedLabel: '10:00 PM',
    ready: true,
    ...overrides,
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Home Assistant customCards registration', () => {
  it('registers lunar-tracker-card once in window.customCards', () => {
    const entries = (window.customCards ?? []).filter((c) => c.type === 'lunar-tracker-card');
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe('Lunar Tracker Card');
    expect(entries[0].preview).toBe(true);
  });
});

describe('<lunar-tracker-card>', () => {
  it('throws on invalid config, exposes HA static helpers, and reports masonry/sections sizing', () => {
    const CardCtor = customElements.get('lunar-tracker-card') as typeof LunarTrackerCard;
    expect(CardCtor).toBeDefined();

    const editorEl = CardCtor.getConfigElement();
    expect(editorEl.tagName.toLowerCase()).toBe('lunar-tracker-card-editor');

    const stub = CardCtor.getStubConfig({ config: { location_name: 'Backyard' } });
    expect(stub.header).toBe('Moon Over Backyard');
    expect(stub.type).toBe(CARD_TYPE);

    const card = document.createElement('lunar-tracker-card') as LunarTrackerCard;
    expect(() => card.setConfig(null as never)).toThrow();

    card.setConfig({ type: CARD_TYPE, header: 'Moon', map_height: 400, grid_options: { rows: 9 } });
    expect(card.getGridOptions().rows).toBe(9);
    expect(card.getCardSize()).toBeGreaterThanOrEqual(8);
  });

  it('defers 3D chunk loading when deferLoad is true, mounts lunar-map on load, and resolves coordinates', async () => {
    const card = document.createElement('lunar-tracker-card') as LunarTrackerCard;
    card.deferLoad = true;
    card.hass = { config: { latitude: 40.758, longitude: -73.9855 } };
    card.setConfig({ type: CARD_TYPE, header: 'Home Moon', map_height: 'auto' });
    document.body.appendChild(card);
    await card.updateComplete;

    // Pre-load shell active, no <lunar-map> mounted yet
    expect(card.shadowRoot!.querySelector('lunar-map')).toBeNull();
    expect(card.shadowRoot!.textContent).toContain('3D Engine Deferred');
    expect(card.shadowRoot!.querySelector('.card-header')?.textContent).toBe('Home Moon');

    // Trigger load and verify <lunar-map> receives hass coordinates
    await card.triggerLoad();
    await card.updateComplete;

    const mapEl = card.shadowRoot!.querySelector('lunar-map');
    expect(mapEl).not.toBeNull();
    expect(mapEl!.latitude).toBe(40.758);
    expect(mapEl!.longitude).toBe(-73.9855);

    // Override coordinates take precedence over hass
    card.setConfig({ type: CARD_TYPE, header: '', latitude: 51.508, longitude: -0.1281 });
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('.card-header')).toBeNull();
    expect(mapEl!.latitude).toBe(51.508);
    expect(mapEl!.longitude).toBe(-0.1281);

    // Reset lazy preview unmounts lunar-map cleanly
    card.resetLazyPreview();
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('lunar-map')).toBeNull();
  });

  it('renders inline, grid, and stacked status footers, reacts to all visibility states, and invokes reframe', async () => {
    const card = document.createElement('lunar-tracker-card') as LunarTrackerCard;
    card.setConfig({ type: CARD_TYPE, status_layout: 'inline' });
    document.body.appendChild(card);
    await card.updateComplete;
    await card.triggerLoad();
    await card.updateComplete;

    const mapEl = card.shadowRoot!.querySelector('lunar-map')!;
    const reframeSpy = vi.fn();
    mapEl.reframe = reframeSpy;

    // 1. Clear above-horizon view
    mapEl.onStatusChange?.(makeStatus());
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('.metrics-inline')).not.toBeNull();
    expect(card.shadowRoot!.querySelector('.status-summary')?.classList.contains('clear')).toBe(true);
    expect(card.shadowRoot!.textContent).toContain('Clear at spot');
    expect(card.shadowRoot!.textContent).toContain('28.4°');
    expect(card.shadowRoot!.textContent).toContain('64%');

    const reframeBtn = card.shadowRoot!.querySelector('.action-btn') as HTMLButtonElement;
    expect(reframeBtn.textContent?.trim()).toBe('Reframe Moon');
    reframeBtn.click();
    expect(reframeSpy).toHaveBeenCalledWith(true);

    // 2. Obstructed with nearby clear zone in grid layout
    card.setConfig({ type: CARD_TYPE, status_layout: 'grid' });
    mapEl.onStatusChange?.(
      makeStatus({
        isObstructed: true,
        unobstructedCellCount: 15,
        statusText: 'Blocked by building — clear area highlighted',
      })
    );
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('.metrics-grid')).not.toBeNull();
    expect(card.shadowRoot!.querySelector('.status-summary')?.classList.contains('obstructed')).toBe(true);
    expect(card.shadowRoot!.textContent).toContain('Clear zone nearby');

    // 3. Obstructed with NO nearby clear zone in stacked layout
    card.setConfig({ type: CARD_TYPE, status_layout: 'stacked' });
    mapEl.onStatusChange?.(
      makeStatus({
        isObstructed: true,
        unobstructedCellCount: 0,
        statusText: 'Blocked by building (no nearby clear area)',
      })
    );
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('.metrics-stacked')).not.toBeNull();
    expect(card.shadowRoot!.textContent).toContain('No clear zone');

    // 4. Below horizon updates button to "Frame Spot" and tone to "below"
    mapEl.onStatusChange?.(
      makeStatus({
        isBelowHorizon: true,
        altitudeDeg: -8.2,
        statusText: 'Moon is below horizon',
      })
    );
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('.status-summary')?.classList.contains('below')).toBe(true);
    expect(card.shadowRoot!.textContent).toContain('Below horizon');
    expect(card.shadowRoot!.querySelector('.action-btn')?.textContent?.trim()).toBe('Frame Spot');

    // 5. Hiding status footer removes .status-footer completely
    card.setConfig({ type: CARD_TYPE, show_status: false });
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('.status-footer')).toBeNull();
  });
});

describe('<lunar-tracker-card-editor>', () => {
  it('emits config-changed for header, height mode, location override, validation, and status options while preserving extra HA fields', async () => {
    const editor = document.createElement('lunar-tracker-card-editor') as LunarTrackerCardEditor;
    editor.hass = { config: { latitude: 40.758, longitude: -73.9855 } };
    editor.setConfig({
      type: CARD_TYPE,
      header: 'Initial',
      map_height: 360,
      grid_options: { columns: 12, rows: 8 },
      card_mod: { style: 'ha-card { color: red; }' },
    });

    const emitted: Record<string, unknown>[] = [];
    editor.addEventListener('config-changed', (e: Event) => {
      emitted.push((e as CustomEvent).detail.config);
    });

    document.body.appendChild(editor);
    await editor.updateComplete;

    // 1. Update header input -> preserves grid_options and card_mod
    const headerInput = editor.shadowRoot!.querySelector('#lt-header') as HTMLInputElement;
    headerInput.value = 'Roof Observatory';
    headerInput.dispatchEvent(new Event('input'));
    await editor.updateComplete;
    expect(emitted.at(-1)?.header).toBe('Roof Observatory');
    expect(emitted.at(-1)?.grid_options).toEqual({ columns: 12, rows: 8 });
    expect(emitted.at(-1)?.card_mod).toEqual({ style: 'ha-card { color: red; }' });

    // 2. Toggle map height to Auto (HA Sections) and back to Fixed px
    const buttons = Array.from(editor.shadowRoot!.querySelectorAll('.seg-btn')) as HTMLButtonElement[];
    const autoBtn = buttons.find((b) => b.textContent?.includes('Auto'))!;
    const fixedBtn = buttons.find((b) => b.textContent?.includes('Fixed'))!;
    autoBtn.click();
    await editor.updateComplete;
    expect(emitted.at(-1)?.map_height).toBe('auto');

    fixedBtn.click();
    await editor.updateComplete;
    expect(emitted.at(-1)?.map_height).toBe(360);

    // Clamps out-of-range fixed pixel input
    const heightNumInput = editor.shadowRoot!.querySelector('input[type="number"]') as HTMLInputElement;
    heightNumInput.value = '9999';
    heightNumInput.dispatchEvent(new Event('change'));
    await editor.updateComplete;
    expect(emitted.at(-1)?.map_height).toBe(800);

    // 3. Switch to Custom Lat/Lng -> emits hass fallback coords; invalid lat shows error without emitting
    const customLocBtn = buttons.find((b) => b.textContent?.includes('Custom Lat/Lng'))!;
    customLocBtn.click();
    await editor.updateComplete;
    expect(emitted.at(-1)?.latitude).toBe(40.758);
    expect(emitted.at(-1)?.longitude).toBe(-73.9855);

    const emitCountBeforeInvalid = emitted.length;
    const latInput = editor.shadowRoot!.querySelector('#lt-lat') as HTMLInputElement;
    latInput.value = '95';
    latInput.dispatchEvent(new Event('input'));
    await editor.updateComplete;
    expect(emitted.length).toBe(emitCountBeforeInvalid);
    expect(editor.shadowRoot!.querySelector('.validation-error')?.textContent).toContain('-90 to 90');

    // Valid latitude clears error & emits
    latInput.value = '51.508';
    latInput.dispatchEvent(new Event('input'));
    await editor.updateComplete;
    expect(editor.shadowRoot!.querySelector('.validation-error')).toBeNull();
    expect(emitted.at(-1)?.latitude).toBe(51.508);

    // Switching back to "Use HA Home" deletes custom latitude/longitude
    const useHomeBtn = buttons.find((b) => b.textContent?.includes('Use HA Home'))!;
    useHomeBtn.click();
    await editor.updateComplete;
    expect(emitted.at(-1)?.latitude).toBeUndefined();
    expect(emitted.at(-1)?.longitude).toBeUndefined();

    // 4. Layout change & individual status item toggle & hide footer toggle
    const gridLayoutBtn = Array.from(
      editor.shadowRoot!.querySelectorAll('.seg-btn')
    ).find((b) => b.textContent?.trim() === 'Grid') as HTMLButtonElement;
    gridLayoutBtn.click();
    await editor.updateComplete;
    expect(emitted.at(-1)?.status_layout).toBe('grid');

    const firstStatusCheck = editor.shadowRoot!.querySelector(
      '.checks-grid input[type="checkbox"]'
    ) as HTMLInputElement;
    firstStatusCheck.checked = false;
    firstStatusCheck.dispatchEvent(new Event('change'));
    await editor.updateComplete;
    expect((emitted.at(-1)?.status_items as Record<string, boolean>).summary).toBe(false);

    const showStatusToggle = editor.shadowRoot!.querySelector(
      '.toggle-row input[type="checkbox"]'
    ) as HTMLInputElement;
    showStatusToggle.checked = false;
    showStatusToggle.dispatchEvent(new Event('change'));
    await editor.updateComplete;
    expect(emitted.at(-1)?.show_status).toBe(false);
  });
});
