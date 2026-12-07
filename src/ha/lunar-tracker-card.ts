import { LitElement, html, css } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { LunarMap, LunarMapStatus } from '../lunar-map';
import {
  computeCardGridOptions,
  computeMasonryCardSize,
  getStubCardConfig,
  hasAnyVisibleStatusItem,
  HomeAssistant,
  LunarTrackerCardConfig,
  normalizeCardConfig,
  NormalizedLunarTrackerCardConfig,
  resolveCardCoordinates,
} from './card-config';

let lunarMapLoaderPromise: Promise<unknown> | null = null;

/**
 * Dynamically imports the 3D MapLibre + deck.gl + Web Worker engine on demand
 * so Home Assistant does not download or parse WebGL code until a card is rendered.
 */
export function loadLunarMapEngine(): Promise<unknown> {
  if (!lunarMapLoaderPromise) {
    lunarMapLoaderPromise = import('../lunar-map').catch((err) => {
      lunarMapLoaderPromise = null;
      throw err;
    });
  }
  return lunarMapLoaderPromise;
}

@customElement('lunar-tracker-card')
export class LunarTrackerCard extends LitElement {
  static styles = css`
    :host {
      display: block;
      height: 100%;
      width: 100%;
      box-sizing: border-box;
      color: var(--primary-text-color, #f1f5f9);
      font-family: var(--ha-card-font-family, inherit);
    }

    ha-card {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      box-sizing: border-box;
      overflow: hidden;
      background: var(--ha-card-background, var(--card-background-color, #0f1420));
      border-radius: var(--ha-card-border-radius, 12px);
      border: var(--ha-card-border-width, 1px) solid
        var(--ha-card-border-color, var(--divider-color, #1e293b));
      box-shadow: var(--ha-card-box-shadow, none);
    }

    .card-header {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px 12px 16px;
      font-size: var(--ha-card-header-font-size, 1.05rem);
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--ha-card-header-color, var(--primary-text-color, #f8fafc));
      border-bottom: 1px solid var(--divider-color, rgba(148, 163, 184, 0.14));
      line-height: 1.3;
    }

    /*
     * Flex sizing works seamlessly in BOTH Home Assistant layouts:
     * - Masonry view (unconstrained parent): uses the configured flex-basis height.
     * - Sections view / card-height (fixed parent height: 100%): grows or shrinks cleanly
     *   to fill the exact allocated grid rows between header and footer.
     */
    .map-stage {
      position: relative;
      flex: 1 1 var(--lunar-map-basis, 360px);
      min-height: 180px;
      width: 100%;
      background: #07090e;
      overflow: hidden;
    }

    .map-stage lunar-map {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    .loader-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 20px;
      text-align: center;
      background: radial-gradient(circle at 50% 35%, #131c2e 0%, #07090e 78%);
      color: #cbd5e1;
    }

    .spinner {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2.5px solid rgba(56, 189, 248, 0.22);
      border-top-color: var(--primary-color, #38bdf8);
      animation: lunar-spin 0.85s linear infinite;
    }

    @keyframes lunar-spin {
      to {
        transform: rotate(360deg);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .spinner {
        animation: none;
        border-color: var(--primary-color, #38bdf8);
      }
    }

    .loader-title {
      font-size: 0.9rem;
      font-weight: 500;
      color: #f1f5f9;
    }

    .loader-sub {
      font-size: 0.78rem;
      color: #94a3b8;
      max-width: 260px;
      line-height: 1.45;
    }

    .action-btn {
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid color-mix(in srgb, var(--primary-color, #38bdf8) 45%, transparent);
      background: color-mix(in srgb, var(--primary-color, #38bdf8) 14%, transparent);
      color: var(--primary-text-color, #e0f2fe);
      font-size: 0.78rem;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .action-btn:hover {
      background: color-mix(in srgb, var(--primary-color, #38bdf8) 24%, transparent);
      border-color: var(--primary-color, #38bdf8);
    }

    .status-footer {
      flex: 0 0 auto;
      padding: 12px 16px;
      border-top: 1px solid var(--divider-color, rgba(148, 163, 184, 0.14));
      background: var(--ha-card-background, var(--card-background-color, #0f1420));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .status-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .status-summary {
      font-size: 0.86rem;
      line-height: 1.4;
      color: var(--primary-text-color, #e2e8f0);
      font-weight: 500;
    }

    .status-summary.clear {
      color: #10b981;
    }

    .status-summary.obstructed {
      color: #f59e0b;
    }

    .status-summary.below {
      color: var(--secondary-text-color, #94a3b8);
    }

    .metrics-inline {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 14px;
      font-size: 0.8rem;
      color: var(--secondary-text-color, #94a3b8);
    }

    .metric-inline-item {
      display: inline-flex;
      align-items: baseline;
      gap: 5px;
      white-space: nowrap;
    }

    .metric-label {
      color: var(--secondary-text-color, #94a3b8);
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .metric-value {
      color: var(--primary-text-color, #f1f5f9);
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 0.82rem;
      font-weight: 500;
    }

    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
      gap: 10px 14px;
    }

    .metric-grid-cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .metrics-stacked {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .metric-stacked-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--divider-color, rgba(148, 163, 184, 0.1));
    }

    .metric-stacked-row:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }
  `;

  @property({ attribute: false }) hass?: HomeAssistant;
  /** Optional custom date passthrough (used by previews; defaults to live time in HA). */
  @property({ attribute: false }) date: Date | string | number | null = null;
  /** Optional preview flag to hold the lazy loader in its pre-load indicator state until clicked. */
  @property({ type: Boolean }) deferLoad = false;

  @state() private _config: NormalizedLunarTrackerCardConfig = normalizeCardConfig();
  @state() private _engineState: 'idle' | 'loading' | 'loaded' | 'error' = 'idle';
  @state() private _loadError = '';
  @state() private _status?: LunarMapStatus;

  @query('lunar-map') private _lunarMapEl?: LunarMap;

  public static getConfigElement(): HTMLElement {
    return document.createElement('lunar-tracker-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): LunarTrackerCardConfig {
    return getStubCardConfig(hass);
  }

  public setConfig(config: LunarTrackerCardConfig): void {
    if (!config) {
      throw new Error('Invalid configuration for lunar-tracker-card');
    }
    this._config = normalizeCardConfig(config);
  }

  public getCardSize(): number {
    return computeMasonryCardSize(this._config);
  }

  public getGridOptions() {
    return computeCardGridOptions(this._config);
  }

  /** Resets visual lazy state (used by the interactive preview to demonstrate on-demand loading). */
  public resetLazyPreview(): void {
    this._status = undefined;
    this._loadError = '';
    this._engineState = 'idle';
  }

  /** Explicitly triggers loading the 3D engine chunk. */
  public async triggerLoad(): Promise<void> {
    if (this._engineState === 'loading' || this._engineState === 'loaded') return;
    this._engineState = 'loading';
    this._loadError = '';
    try {
      await loadLunarMapEngine();
      this._engineState = 'loaded';
    } catch (err) {
      this._loadError =
        err instanceof Error ? err.message : 'Unable to load the 3D lunar renderer chunk.';
      this._engineState = 'error';
    }
  }

  connectedCallback(): void {
    super.connectedCallback();
    if (!this.deferLoad && this._engineState === 'idle') {
      void this.triggerLoad();
    }
  }

  updated(changedProps: Map<PropertyKey, unknown>): void {
    if (changedProps.has('deferLoad') && !this.deferLoad && this._engineState === 'idle') {
      void this.triggerLoad();
    }
  }

  private handleStatusChange = (status: LunarMapStatus): void => {
    this._status = status;
  };

  private handleReframe = (): void => {
    this._lunarMapEl?.reframe(true);
  };

  private renderStatusMetrics(): ReturnType<typeof html> {
    const items = this._config.status_items;
    const st = this._status;
    const metrics: Array<{ label: string; value: string }> = [];

    if (items.altitude) {
      metrics.push({
        label: 'Altitude',
        value: st ? `${st.altitudeDeg.toFixed(1)}°` : '—',
      });
    }
    if (items.azimuth) {
      metrics.push({
        label: 'Azimuth',
        value: st ? `${st.azimuthDeg.toFixed(1)}°` : '—',
      });
    }
    if (items.illumination) {
      metrics.push({
        label: 'Illumination',
        value: st ? `${st.illuminationPct}%` : '—',
      });
    }
    if (items.clear_area) {
      let clearVal = '—';
      if (st) {
        if (st.isBelowHorizon) {
          clearVal = 'Below horizon';
        } else if (!st.isObstructed) {
          clearVal = 'Clear at spot';
        } else if (st.unobstructedCellCount > 0) {
          clearVal = 'Clear zone nearby';
        } else {
          clearVal = 'No clear zone';
        }
      }
      metrics.push({ label: 'Sightline', value: clearVal });
    }

    if (metrics.length === 0) {
      return html``;
    }

    if (this._config.status_layout === 'grid') {
      return html`
        <div class="metrics-grid">
          ${metrics.map(
            (m) => html`
              <div class="metric-grid-cell">
                <span class="metric-label">${m.label}</span>
                <span class="metric-value">${m.value}</span>
              </div>
            `
          )}
        </div>
      `;
    }

    if (this._config.status_layout === 'stacked') {
      return html`
        <div class="metrics-stacked">
          ${metrics.map(
            (m) => html`
              <div class="metric-stacked-row">
                <span class="metric-label">${m.label}</span>
                <span class="metric-value">${m.value}</span>
              </div>
            `
          )}
        </div>
      `;
    }

    return html`
      <div class="metrics-inline">
        ${metrics.map(
          (m) => html`
            <span class="metric-inline-item">
              <span class="metric-label">${m.label}</span>
              <span class="metric-value">${m.value}</span>
            </span>
          `
        )}
      </div>
    `;
  }

  render() {
    const coords = resolveCardCoordinates(this._config, this.hass);
    const hasHeader = this._config.header.trim().length > 0;
    const showFooter =
      this._config.show_status && hasAnyVisibleStatusItem(this._config.status_items);
    const mapBasis =
      this._config.map_height === 'auto' ? '320px' : `${this._config.map_height}px`;

    const summaryTone = !this._status
      ? 'below'
      : this._status.isBelowHorizon
        ? 'below'
        : this._status.isObstructed
          ? 'obstructed'
          : 'clear';

    return html`
      <ha-card>
        ${hasHeader ? html`<div class="card-header">${this._config.header}</div>` : ''}

        <div class="map-stage" style="--lunar-map-basis: ${mapBasis};">
          ${this._engineState === 'loaded'
            ? html`
                <lunar-map
                  .latitude=${coords.latitude}
                  .longitude=${coords.longitude}
                  .date=${this.date}
                  .controlsSafeLeftPx=${0}
                  .controlsSafeTopPx=${0}
                  .onStatusChange=${this.handleStatusChange}
                ></lunar-map>
              `
            : this._engineState === 'error'
              ? html`
                  <div class="loader-overlay">
                    <div class="loader-title">Could not load 3D lunar map</div>
                    <div class="loader-sub">${this._loadError}</div>
                    <button type="button" class="action-btn" @click=${() => this.triggerLoad()}>
                      Retry
                    </button>
                  </div>
                `
              : this._engineState === 'idle' && this.deferLoad
                ? html`
                    <div class="loader-overlay">
                      <div class="loader-title">3D Engine Deferred (Lazy Shell Active)</div>
                      <div class="loader-sub">
                        Only the lightweight Home Assistant card shell is loaded. Click below to
                        fetch and mount the 3D WebGL renderer chunk on demand.
                      </div>
                      <button type="button" class="action-btn" @click=${() => this.triggerLoad()}>
                        Load 3D Lunar Map
                      </button>
                    </div>
                  `
                : html`
                    <div class="loader-overlay" role="status" aria-live="polite">
                      <div class="spinner" aria-hidden="true"></div>
                      <div class="loader-title">Loading 3D lunar map…</div>
                      <div class="loader-sub">Fetching 3D buildings, terrain, and lunar optics</div>
                    </div>
                  `}
        </div>

        ${showFooter
          ? html`
              <div class="status-footer">
                ${this._config.status_items.summary || this._config.status_items.reframe
                  ? html`
                      <div class="status-top-row">
                        ${this._config.status_items.summary
                          ? html`
                              <span class="status-summary ${summaryTone}">
                                ${this._status
                                  ? this._status.statusText
                                  : this._engineState === 'loaded'
                                    ? 'Computing lunar sightline…'
                                    : 'Waiting for 3D map…'}
                              </span>
                            `
                          : html`<span></span>`}
                        ${this._config.status_items.reframe
                          ? html`
                              <button
                                type="button"
                                class="action-btn"
                                ?disabled=${this._engineState !== 'loaded'}
                                @click=${this.handleReframe}
                              >
                                ${this._status?.isBelowHorizon ? 'Frame Spot' : 'Reframe Moon'}
                              </button>
                            `
                          : ''}
                      </div>
                    `
                  : ''}
                ${this.renderStatusMetrics()}
              </div>
            `
          : ''}
      </ha-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lunar-tracker-card': LunarTrackerCard;
  }
}
