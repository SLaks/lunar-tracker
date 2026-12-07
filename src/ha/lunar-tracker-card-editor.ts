import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  CARD_TYPE,
  DEFAULT_CARD_LATITUDE,
  DEFAULT_CARD_LONGITUDE,
  DEFAULT_MAP_HEIGHT_PX,
  HomeAssistant,
  isValidLatitude,
  isValidLongitude,
  LunarStatusItemsConfig,
  LunarStatusLayout,
  LunarTrackerCardConfig,
  MAX_MAP_HEIGHT_PX,
  MIN_MAP_HEIGHT_PX,
  normalizeCardConfig,
  resolveCardCoordinates,
} from './card-config';

const STATUS_ITEM_OPTIONS: Array<{
  key: keyof LunarStatusItemsConfig;
  label: string;
}> = [
  { key: 'summary', label: 'Visibility summary' },
  { key: 'altitude', label: 'Altitude (°)' },
  { key: 'azimuth', label: 'Azimuth (°)' },
  { key: 'illumination', label: 'Illumination (%)' },
  { key: 'clear_area', label: 'Clear area status' },
  { key: 'reframe', label: 'Reframe button' },
];

const LAYOUT_OPTIONS: Array<{ value: LunarStatusLayout; label: string }> = [
  { value: 'inline', label: 'Inline' },
  { value: 'grid', label: 'Grid' },
  { value: 'stacked', label: 'Stacked' },
];

@customElement('lunar-tracker-card-editor')
export class LunarTrackerCardEditor extends LitElement {
  static styles = css`
    :host {
      display: block;
      color: var(--primary-text-color, #e2e8f0);
      font-family: var(--ha-card-font-family, inherit);
    }
    .editor {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .section {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--divider-color, rgba(148, 163, 184, 0.18));
    }
    .section:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }
    .section-title {
      margin: 0;
      font-size: 0.78rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--secondary-text-color, #94a3b8);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .field-label {
      font-size: 0.85rem;
      font-weight: 500;
      color: var(--primary-text-color, #e2e8f0);
    }
    .field-hint {
      font-size: 0.76rem;
      color: var(--secondary-text-color, #94a3b8);
      line-height: 1.4;
    }
    input[type='text'],
    input[type='number'] {
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--divider-color, rgba(148, 163, 184, 0.25));
      background: var(--secondary-background-color, rgba(15, 23, 42, 0.75));
      color: var(--primary-text-color, #f8fafc);
      font-size: 0.875rem;
      font-family: inherit;
      outline: none;
      transition: border-color 140ms ease;
    }
    input[type='text']:focus,
    input[type='number']:focus {
      border-color: var(--primary-color, #38bdf8);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .range-row {
      display: grid;
      grid-template-columns: 1fr 84px;
      align-items: center;
      gap: 10px;
    }
    input[type='range'] {
      width: 100%;
      accent-color: var(--primary-color, #38bdf8);
      cursor: pointer;
    }
    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      cursor: pointer;
      user-select: none;
    }
    .toggle-row input[type='checkbox'] {
      width: 16px;
      height: 16px;
      accent-color: var(--primary-color, #38bdf8);
      cursor: pointer;
    }
    .segmented {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
    }
    .seg-btn {
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--divider-color, rgba(148, 163, 184, 0.24));
      background: transparent;
      color: var(--secondary-text-color, #cbd5e1);
      font-size: 0.82rem;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .seg-btn:hover {
      border-color: var(--primary-color, #38bdf8);
      color: var(--primary-text-color, #f8fafc);
    }
    .seg-btn.active {
      background: color-mix(in srgb, var(--primary-color, #38bdf8) 18%, transparent);
      border-color: var(--primary-color, #38bdf8);
      color: var(--primary-text-color, #f8fafc);
    }
    .segmented-two {
      grid-template-columns: 1fr 1fr;
    }
    .checks-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 12px;
    }
    .check-item {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.84rem;
      cursor: pointer;
      user-select: none;
    }
    .check-item input[type='checkbox'] {
      width: 15px;
      height: 15px;
      margin: 0;
      accent-color: var(--primary-color, #38bdf8);
      cursor: pointer;
    }
    .mono {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .validation-error {
      font-size: 0.76rem;
      color: #f87171;
    }
  `;

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _rawConfig: LunarTrackerCardConfig = { type: CARD_TYPE };
  @state() private _useCustomLocation = false;
  @state() private _latDraft = '';
  @state() private _lngDraft = '';
  @state() private _coordError = '';

  public setConfig(config: LunarTrackerCardConfig): void {
    this._rawConfig = { ...(config ?? {}), type: config?.type ?? CARD_TYPE };
    const hasOverride =
      isValidLatitude(this._rawConfig.latitude) && isValidLongitude(this._rawConfig.longitude);
    this._useCustomLocation = hasOverride;
    if (hasOverride) {
      this._latDraft = String(this._rawConfig.latitude);
      this._lngDraft = String(this._rawConfig.longitude);
    } else {
      const resolved = resolveCardCoordinates(normalizeCardConfig(this._rawConfig), this.hass);
      this._latDraft = resolved.latitude.toFixed(5);
      this._lngDraft = resolved.longitude.toFixed(5);
    }
    this._coordError = '';
  }

  private emitConfig(nextConfig: LunarTrackerCardConfig): void {
    this._rawConfig = nextConfig;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: nextConfig },
        bubbles: true,
        composed: true,
      })
    );
  }

  private handleHeaderInput(e: Event): void {
    const value = (e.target as HTMLInputElement).value;
    this.emitConfig({
      ...this._rawConfig,
      header: value,
    });
  }

  private handleMapHeightMode(autoMode: boolean): void {
    const nextHeight = autoMode
      ? 'auto'
      : typeof this._rawConfig.map_height === 'number'
        ? this._rawConfig.map_height
        : DEFAULT_MAP_HEIGHT_PX;
    this.emitConfig({
      ...this._rawConfig,
      map_height: nextHeight,
    });
  }

  private handleMapHeightValue(rawValue: string): void {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.round(
      Math.max(MIN_MAP_HEIGHT_PX, Math.min(MAX_MAP_HEIGHT_PX, parsed))
    );
    this.emitConfig({
      ...this._rawConfig,
      map_height: clamped,
    });
  }

  private handleLocationModeToggle(useCustom: boolean): void {
    this._useCustomLocation = useCustom;
    this._coordError = '';
    if (!useCustom) {
      const next = { ...this._rawConfig };
      delete next.latitude;
      delete next.longitude;
      this.emitConfig(next);
      return;
    }

    const lat = Number(this._latDraft);
    const lng = Number(this._lngDraft);
    const fallbackLat = this.hass?.config?.latitude ?? DEFAULT_CARD_LATITUDE;
    const fallbackLng = this.hass?.config?.longitude ?? DEFAULT_CARD_LONGITUDE;
    const validLat = isValidLatitude(lat) ? lat : fallbackLat;
    const validLng = isValidLongitude(lng) ? lng : fallbackLng;
    this._latDraft = String(validLat);
    this._lngDraft = String(validLng);
    this.emitConfig({
      ...this._rawConfig,
      latitude: validLat,
      longitude: validLng,
    });
  }

  private handleCoordinateInput(field: 'lat' | 'lng', value: string): void {
    if (field === 'lat') {
      this._latDraft = value;
    } else {
      this._lngDraft = value;
    }
    const lat = Number(this._latDraft);
    const lng = Number(this._lngDraft);
    if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
      this._coordError = 'Latitude must be -90 to 90 and longitude -180 to 180.';
      return;
    }
    this._coordError = '';
    this.emitConfig({
      ...this._rawConfig,
      latitude: lat,
      longitude: lng,
    });
  }

  private handleShowStatusChange(e: Event): void {
    const checked = (e.target as HTMLInputElement).checked;
    this.emitConfig({
      ...this._rawConfig,
      show_status: checked,
    });
  }

  private handleStatusLayoutChange(layout: LunarStatusLayout): void {
    this.emitConfig({
      ...this._rawConfig,
      status_layout: layout,
    });
  }

  private handleStatusItemToggle(key: keyof LunarStatusItemsConfig, checked: boolean): void {
    const normalized = normalizeCardConfig(this._rawConfig);
    this.emitConfig({
      ...this._rawConfig,
      status_items: {
        ...normalized.status_items,
        [key]: checked,
      },
    });
  }

  render() {
    const normalized = normalizeCardConfig(this._rawConfig);
    const isAutoHeight = normalized.map_height === 'auto';
    const numericHeight = isAutoHeight ? DEFAULT_MAP_HEIGHT_PX : (normalized.map_height as number);
    const hassLat = this.hass?.config?.latitude;
    const hassLng = this.hass?.config?.longitude;
    const hassCoordsLabel =
      isValidLatitude(hassLat) && isValidLongitude(hassLng)
        ? `${hassLat.toFixed(5)}, ${hassLng.toFixed(5)}`
        : 'Not set in Home Assistant (fallback: Googleplex)';

    return html`
      <div class="editor">
        <div class="section">
          <h4 class="section-title">Appearance & Sizing</h4>
          <div class="field">
            <label class="field-label" for="lt-header">Card header</label>
            <input
              id="lt-header"
              type="text"
              placeholder="Leave blank to hide header"
              .value=${normalized.header}
              @input=${this.handleHeaderInput}
            />
          </div>

          <div class="field">
            <span class="field-label">Map height</span>
            <div class="segmented segmented-two">
              <button
                type="button"
                class="seg-btn ${isAutoHeight ? 'active' : ''}"
                @click=${() => this.handleMapHeightMode(true)}
              >
                Auto (HA Sections)
              </button>
              <button
                type="button"
                class="seg-btn ${!isAutoHeight ? 'active' : ''}"
                @click=${() => this.handleMapHeightMode(false)}
              >
                Fixed px
              </button>
            </div>
            ${!isAutoHeight
              ? html`
                  <div class="range-row">
                    <input
                      type="range"
                      min=${MIN_MAP_HEIGHT_PX}
                      max=${MAX_MAP_HEIGHT_PX}
                      step="10"
                      .value=${String(numericHeight)}
                      @input=${(e: Event) =>
                        this.handleMapHeightValue((e.target as HTMLInputElement).value)}
                    />
                    <input
                      class="mono"
                      type="number"
                      min=${MIN_MAP_HEIGHT_PX}
                      max=${MAX_MAP_HEIGHT_PX}
                      step="10"
                      .value=${String(numericHeight)}
                      @change=${(e: Event) =>
                        this.handleMapHeightValue((e.target as HTMLInputElement).value)}
                    />
                  </div>
                `
              : ''}
            <span class="field-hint">
              In Home Assistant Sections view, the map automatically fills the card height set in
              the Layout tab.
            </span>
          </div>
        </div>

        <div class="section">
          <h4 class="section-title">Location</h4>
          <div class="segmented segmented-two">
            <button
              type="button"
              class="seg-btn ${!this._useCustomLocation ? 'active' : ''}"
              @click=${() => this.handleLocationModeToggle(false)}
            >
              Use HA Home
            </button>
            <button
              type="button"
              class="seg-btn ${this._useCustomLocation ? 'active' : ''}"
              @click=${() => this.handleLocationModeToggle(true)}
            >
              Custom Lat/Lng
            </button>
          </div>
          ${!this._useCustomLocation
            ? html`
                <span class="field-hint">
                  Home Assistant location: <span class="mono">${hassCoordsLabel}</span>
                </span>
              `
            : html`
                <div class="two-col">
                  <div class="field">
                    <label class="field-label" for="lt-lat">Latitude</label>
                    <input
                      id="lt-lat"
                      class="mono"
                      type="number"
                      step="any"
                      .value=${this._latDraft}
                      @input=${(e: Event) =>
                        this.handleCoordinateInput('lat', (e.target as HTMLInputElement).value)}
                    />
                  </div>
                  <div class="field">
                    <label class="field-label" for="lt-lng">Longitude</label>
                    <input
                      id="lt-lng"
                      class="mono"
                      type="number"
                      step="any"
                      .value=${this._lngDraft}
                      @input=${(e: Event) =>
                        this.handleCoordinateInput('lng', (e.target as HTMLInputElement).value)}
                    />
                  </div>
                </div>
                ${this._coordError
                  ? html`<span class="validation-error">${this._coordError}</span>`
                  : ''}
              `}
        </div>

        <div class="section">
          <h4 class="section-title">Status Footer</h4>
          <label class="toggle-row">
            <span class="field-label">Show status footer</span>
            <input
              type="checkbox"
              .checked=${normalized.show_status}
              @change=${this.handleShowStatusChange}
            />
          </label>

          ${normalized.show_status
            ? html`
                <div class="field">
                  <span class="field-label">Footer layout</span>
                  <div class="segmented">
                    ${LAYOUT_OPTIONS.map(
                      (opt) => html`
                        <button
                          type="button"
                          class="seg-btn ${normalized.status_layout === opt.value ? 'active' : ''}"
                          @click=${() => this.handleStatusLayoutChange(opt.value)}
                        >
                          ${opt.label}
                        </button>
                      `
                    )}
                  </div>
                </div>

                <div class="field">
                  <span class="field-label">Fields to display</span>
                  <div class="checks-grid">
                    ${STATUS_ITEM_OPTIONS.map(
                      (item) => html`
                        <label class="check-item">
                          <input
                            type="checkbox"
                            .checked=${normalized.status_items[item.key]}
                            @change=${(e: Event) =>
                              this.handleStatusItemToggle(
                                item.key,
                                (e.target as HTMLInputElement).checked
                              )}
                          />
                          <span>${item.label}</span>
                        </label>
                      `
                    )}
                  </div>
                </div>
              `
            : ''}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lunar-tracker-card-editor': LunarTrackerCardEditor;
  }
}
