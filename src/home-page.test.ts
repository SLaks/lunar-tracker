// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./lunar-map', () => ({
  DEFAULT_LATITUDE: 37.42182,
  DEFAULT_LONGITUDE: -122.08444,
}));

import './home-page';
import type { LunarHomePage } from './home-page';

function findButton(root: ShadowRoot, label: string): HTMLButtonElement {
  const btn = Array.from(root.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === label
  );
  if (!btn) {
    throw new Error(`Button "${label}" not found`);
  }
  return btn;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('<lunar-home-page> interactive demo & Paste Lat/Lng flow', () => {
  it('reads coordinates directly from clipboard on Paste Lat/Lng click and updates map location', async () => {
    const readText = vi.fn().mockResolvedValue('Empire State: 40.74844, -73.98566');
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText },
      configurable: true,
    });

    const page = document.createElement('lunar-home-page') as LunarHomePage;
    document.body.appendChild(page);
    await page.updateComplete;

    findButton(page.shadowRoot!, 'Paste Lat/Lng').click();
    await new Promise((r) => setTimeout(r, 0));
    await page.updateComplete;

    expect(readText).toHaveBeenCalledTimes(1);
    const mapEl = page.shadowRoot!.querySelector('lunar-map') as HTMLElement & {
      latitude: number;
      longitude: number;
    };
    expect(mapEl.latitude).toBeCloseTo(40.74844, 5);
    expect(mapEl.longitude).toBeCloseTo(-73.98566, 5);
    // Inline paste box stays closed when clipboard immediately succeeded
    expect(page.shadowRoot!.querySelector('.paste-coord-input')).toBeNull();
  });

  it('falls back to inline paste bar when clipboard is blocked, parses on paste/Enter/Go, handles errors, and closes on Escape', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: vi.fn().mockRejectedValue(new Error('Permission denied')) },
      configurable: true,
    });

    const page = document.createElement('lunar-home-page') as LunarHomePage;
    document.body.appendChild(page);
    await page.updateComplete;

    // Click opens inline paste bar when clipboard throws
    findButton(page.shadowRoot!, 'Paste Lat/Lng').click();
    await new Promise((r) => setTimeout(r, 0));
    await page.updateComplete;

    const input = page.shadowRoot!.querySelector('.paste-coord-input') as HTMLInputElement;
    expect(input).not.toBeNull();

    // Invalid string shows inline error notice without closing
    input.value = 'not coordinates at all';
    input.dispatchEvent(new Event('input'));
    findButton(page.shadowRoot!, 'Go').click();
    await page.updateComplete;
    expect(page.shadowRoot!.querySelector('.geo-notice')?.textContent).toContain(
      'Could not find a valid latitude & longitude'
    );

    // Editing input clears stale error notice
    input.value = 'https://www.google.com/maps/@35.658581,139.745433,17z';
    input.dispatchEvent(new Event('input'));
    await page.updateComplete;
    expect(page.shadowRoot!.querySelector('.geo-notice')).toBeNull();

    // Pressing Enter submits valid URL coordinates and closes the bar
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await page.updateComplete;

    const mapEl = page.shadowRoot!.querySelector('lunar-map') as HTMLElement & {
      latitude: number;
      longitude: number;
    };
    expect(mapEl.latitude).toBeCloseTo(35.658581, 5);
    expect(mapEl.longitude).toBeCloseTo(139.745433, 5);
    expect(page.shadowRoot!.querySelector('.paste-coord-input')).toBeNull();

    // Re-open bar and verify Escape closes it cleanly
    findButton(page.shadowRoot!, 'Paste Lat/Lng').click();
    await new Promise((r) => setTimeout(r, 0));
    await page.updateComplete;
    const reopened = page.shadowRoot!.querySelector('.paste-coord-input') as HTMLInputElement;
    expect(reopened).not.toBeNull();
    reopened.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await page.updateComplete;
    expect(page.shadowRoot!.querySelector('.paste-coord-input')).toBeNull();
  });

  it('switches location presets, validates manual Lat/Lng inputs, and applies viewport presets', async () => {
    const page = document.createElement('lunar-home-page') as LunarHomePage;
    document.body.appendChild(page);
    await page.updateComplete;

    const mapEl = page.shadowRoot!.querySelector('lunar-map') as HTMLElement & {
      latitude: number;
      longitude: number;
    };

    // Preset click updates coordinates
    findButton(page.shadowRoot!, 'Trafalgar Sq').click();
    await page.updateComplete;
    expect(mapEl.latitude).toBeCloseTo(51.508, 3);
    expect(mapEl.longitude).toBeCloseTo(-0.1281, 4);

    // Manual coordinate inputs accept valid values and ignore out-of-range values
    const [latInput, lngInput] = Array.from(
      page.shadowRoot!.querySelectorAll('.coord-input')
    ) as HTMLInputElement[];

    latInput.value = '120'; // invalid -> ignored
    latInput.dispatchEvent(new Event('change'));
    await page.updateComplete;
    expect(mapEl.latitude).toBeCloseTo(51.508, 3);

    latInput.value = '-33.8688';
    latInput.dispatchEvent(new Event('change'));
    lngInput.value = '151.2093';
    lngInput.dispatchEvent(new Event('change'));
    await page.updateComplete;
    expect(mapEl.latitude).toBeCloseTo(-33.8688, 4);
    expect(mapEl.longitude).toBeCloseTo(151.2093, 4);

    // Viewport preset switches aspect badge to Portrait
    findButton(page.shadowRoot!, 'Portrait 390×640').click();
    await page.updateComplete;
    expect(page.shadowRoot!.querySelector('.frame-dims')?.textContent).toContain('Portrait');

    // Time override toggle exposes date/time inputs and step buttons (+1d, +1h)
    const overrideCheckbox = page.shadowRoot!.querySelector(
      'input[type="checkbox"]'
    ) as HTMLInputElement;
    overrideCheckbox.checked = true;
    overrideCheckbox.dispatchEvent(new Event('change'));
    await page.updateComplete;

    const dateInput = page.shadowRoot!.querySelector('.date-input') as HTMLInputElement;
    const timeInput = page.shadowRoot!.querySelector('.time-input') as HTMLInputElement;
    expect(dateInput).not.toBeNull();
    expect(timeInput).not.toBeNull();

    dateInput.value = '2026-12-31';
    dateInput.dispatchEvent(new Event('change'));
    timeInput.value = '23:30';
    timeInput.dispatchEvent(new Event('change'));
    await page.updateComplete;

    findButton(page.shadowRoot!, '+1h').click();
    await page.updateComplete;
    expect(dateInput.value).toBe('2027-01-01');
    expect(timeInput.value).toBe('00:30');

    // Watch Moon Move toggles into playing state and Pause Sky Motion stops it cleanly
    findButton(page.shadowRoot!, 'Watch Moon Move').click();
    await page.updateComplete;
    expect(findButton(page.shadowRoot!, 'Pause Sky Motion')).toBeDefined();
    findButton(page.shadowRoot!, 'Pause Sky Motion').click();
    await page.updateComplete;
    expect(findButton(page.shadowRoot!, 'Watch Moon Move')).toBeDefined();
  });
});
