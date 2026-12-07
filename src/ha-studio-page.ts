import { LitElement, html, css } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import './ha/index';
import type { LunarTrackerCard } from './ha/lunar-tracker-card';
import type { LunarTrackerCardEditor } from './ha/lunar-tracker-card-editor';
import {
  computeCardGridOptions,
  computeMasonryCardSize,
  DEFAULT_CARD_LATITUDE,
  DEFAULT_CARD_LONGITUDE,
  DEFAULT_STATUS_ITEMS,
  formatCardConfigYaml,
  HomeAssistant,
  LunarTrackerCardConfig,
  normalizeCardConfig,
} from './ha/card-config';

const SIMULATED_HOMES: Array<{
  id: string;
  label: string;
  hass: HomeAssistant;
}> = [
  {
    id: 'googleplex',
    label: 'Googleplex Home',
    hass: {
      config: {
        location_name: 'Googleplex B43',
        latitude: DEFAULT_CARD_LATITUDE,
        longitude: DEFAULT_CARD_LONGITUDE,
      },
    },
  },
  {
    id: 'manhattan',
    label: 'Manhattan Apt',
    hass: {
      config: {
        location_name: 'Midtown',
        latitude: 40.758,
        longitude: -73.9855,
      },
    },
  },
  {
    id: 'london',
    label: 'London Flat',
    hass: {
      config: {
        location_name: 'Westminster',
        latitude: 51.508,
        longitude: -0.1281,
      },
    },
  },
];

@customElement('lunar-ha-studio-page')
export class LunarHaStudioPage extends LitElement {
  static styles = css`
    :host {
      display: block;
      color: #f1f5f9;
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    }

    .container {
      max-width: 1240px;
      margin: 0 auto;
      padding: 36px 24px 64px;
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.85rem;
      color: #38bdf8;
      text-decoration: none;
      margin-bottom: 14px;
    }

    .back-link:hover {
      color: #7dd3fc;
    }

    .page-header {
      margin-bottom: 24px;
    }

    .page-header h1 {
      margin: 0;
      font-size: clamp(1.75rem, 3vw, 2.5rem);
      font-weight: 600;
      letter-spacing: -0.02em;
      color: #f8fafc;
    }

    .page-header p {
      margin: 10px 0 0;
      font-size: 0.96rem;
      line-height: 1.6;
      color: #94a3b8;
      max-width: 72ch;
    }

    /* Simulator Bar */
    .sim-bar {
      background: #0f1420;
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 14px 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 18px;
      margin-bottom: 24px;
    }

    .sim-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .sim-label {
      font-size: 0.72rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #64748b;
      white-space: nowrap;
    }

    .sim-btn {
      padding: 6px 11px;
      border-radius: 7px;
      border: 1px solid #1e293b;
      background: #131a29;
      color: #cbd5e1;
      font-size: 0.8rem;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .sim-btn:hover {
      border-color: #38bdf8;
      color: #f8fafc;
    }

    .sim-btn.active {
      background: rgba(56, 189, 248, 0.16);
      border-color: #38bdf8;
      color: #e0f2fe;
    }

    .sim-range {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 0.8rem;
      color: #cbd5e1;
    }

    .sim-range input[type='range'] {
      width: 110px;
      accent-color: #38bdf8;
      cursor: pointer;
    }

    .mono {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }

    /* Two-column workbench */
    .studio-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(320px, 0.75fr);
      gap: 24px;
      align-items: start;
    }

    .preview-canvas {
      border-radius: 14px;
      border: 1px solid #1e293b;
      padding: 20px;
      background: #0b101b;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .preview-canvas.ha-light {
      background: #f1f5f9;
      border-color: #cbd5e1;
      --ha-card-background: #ffffff;
      --card-background-color: #ffffff;
      --secondary-background-color: #f1f5f9;
      --primary-text-color: #0f172a;
      --secondary-text-color: #475569;
      --divider-color: rgba(15, 23, 42, 0.12);
      --ha-card-border-color: #e2e8f0;
      --primary-color: #0284c7;
    }

    .preview-canvas.ha-dark {
      --ha-card-background: #141b29;
      --card-background-color: #141b29;
      --secondary-background-color: #0b101b;
      --primary-text-color: #f1f5f9;
      --secondary-text-color: #94a3b8;
      --divider-color: rgba(148, 163, 184, 0.16);
      --ha-card-border-color: #1e293b;
      --primary-color: #38bdf8;
    }

    .canvas-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 0.78rem;
      color: var(--secondary-text-color, #94a3b8);
    }

    /* Simulated Home Assistant 12-column Sections Grid */
    .ha-sections-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 8px;
      width: 100%;
    }

    .ha-section-slot {
      width: 100%;
      min-width: 0;
    }

    .ha-masonry-slot {
      width: 100%;
      max-width: 560px;
      margin: 0 auto;
    }

    .sidebar {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .panel {
      background: #0f1420;
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 18px;
    }

    .panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 1px solid #1e293b;
    }

    .panel-title {
      margin: 0;
      font-size: 0.96rem;
      font-weight: 600;
      color: #f8fafc;
    }

    .yaml-box {
      margin: 0;
      padding: 14px;
      border-radius: 8px;
      background: #07090e;
      border: 1px solid #1e293b;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.78rem;
      line-height: 1.55;
      color: #cbd5e1;
      overflow-x: auto;
    }

    @media (max-width: 980px) {
      .studio-grid {
        grid-template-columns: 1fr;
      }
    }
  `;

  @query('lunar-tracker-card') private _cardEl?: LunarTrackerCard;
  @query('lunar-tracker-card-editor') private _editorEl?: LunarTrackerCardEditor;

  @state() private _selectedHomeId = 'googleplex';
  @state() private _layoutMode: 'sections' | 'masonry' = 'sections';
  @state() private _sectionColumns = 12;
  @state() private _sectionRows = 7;
  @state() private _haTheme: 'dark' | 'light' = 'dark';
  @state() private _deferLoad = false;
  @state() private _copied = false;

  @state() private _cardConfig: LunarTrackerCardConfig = {
    type: 'custom:lunar-tracker-card',
    header: 'Moon Over Googleplex B43',
    map_height: 'auto',
    show_status: true,
    status_layout: 'inline',
    status_items: { ...DEFAULT_STATUS_ITEMS },
    grid_options: {
      columns: 12,
      rows: 7,
    },
  };

  private getSimulatedHass(): HomeAssistant {
    const preset =
      SIMULATED_HOMES.find((h) => h.id === this._selectedHomeId) ?? SIMULATED_HOMES[0];
    return {
      ...preset.hass,
      themes: {
        darkMode: this._haTheme === 'dark',
      },
    };
  }

  firstUpdated(): void {
    this.syncCardAndEditor();
  }

  updated(): void {
    this.syncCardAndEditor();
  }

  private syncCardAndEditor(): void {
    const hass = this.getSimulatedHass();
    if (this._cardEl) {
      this._cardEl.hass = hass;
      this._cardEl.setConfig(this._cardConfig);
    }
    if (this._editorEl) {
      this._editorEl.hass = hass;
      this._editorEl.setConfig(this._cardConfig);
    }
  }

  private handleEditorConfigChanged(e: CustomEvent<{ config: LunarTrackerCardConfig }>): void {
    const nextConfig = { ...e.detail.config };
    if (this._layoutMode === 'sections') {
      nextConfig.grid_options = {
        ...(nextConfig.grid_options ?? {}),
        columns: this._sectionColumns,
        rows: this._sectionRows,
      };
    }
    this._cardConfig = nextConfig;
  }

  private handleLayoutMode(mode: 'sections' | 'masonry'): void {
    this._layoutMode = mode;
    if (mode === 'sections') {
      this._cardConfig = {
        ...this._cardConfig,
        grid_options: {
          columns: this._sectionColumns,
          rows: this._sectionRows,
        },
      };
    } else {
      const next = { ...this._cardConfig };
      delete next.grid_options;
      if (next.map_height === 'auto') {
        next.map_height = 360;
      }
      this._cardConfig = next;
    }
  }

  private handleSectionRows(rows: number): void {
    this._sectionRows = rows;
    this._cardConfig = {
      ...this._cardConfig,
      grid_options: {
        ...(this._cardConfig.grid_options ?? {}),
        columns: this._sectionColumns,
        rows,
      },
    };
  }

  private handleSectionColumns(columns: number): void {
    this._sectionColumns = columns;
    this._cardConfig = {
      ...this._cardConfig,
      grid_options: {
        ...(this._cardConfig.grid_options ?? {}),
        columns,
        rows: this._sectionRows,
      },
    };
  }

  private handleTestLazyLoad(): void {
    this._deferLoad = true;
    this._cardEl?.resetLazyPreview();
  }

  private async handleCopyYaml(): Promise<void> {
    const yaml = formatCardConfigYaml(this._cardConfig);
    try {
      await navigator.clipboard.writeText(yaml);
      this._copied = true;
      window.setTimeout(() => {
        this._copied = false;
      }, 1800);
    } catch {
      this._copied = false;
    }
  }

  private navigateHome(e: Event): void {
    e.preventDefault();
    this.dispatchEvent(
      new CustomEvent('navigate-route', {
        detail: { route: 'home' },
        bubbles: true,
        composed: true,
      })
    );
  }

  render() {
    const normalized = normalizeCardConfig(this._cardConfig);
    const gridOptions = computeCardGridOptions(normalized);
    const masonrySize = computeMasonryCardSize(normalized);
    // Home Assistant Sections row formula: 56px per row + 8px gap between rows
    const sectionHeightPx = this._sectionRows * 56 + (this._sectionRows - 1) * 8;
    const yamlText = formatCardConfigYaml(this._cardConfig);

    return html`
      <div class="container">
        <a href="#/" class="back-link" @click=${this.navigateHome}>← Back to Lunar Tracker Home</a>

        <div class="page-header">
          <h1>Home Assistant Card Studio</h1>
          <p>
            Configure the real <span class="mono">&lt;lunar-tracker-card&gt;</span> and its visual
            editor live. Test Home Assistant's Sections grid height (<span class="mono"
              >grid_options.rows</span
            >), Masonry view, theme inheritance, lazy engine loading, and copy your ready-to-paste
            Lovelace YAML.
          </p>
        </div>

        <div class="sim-bar">
          <div class="sim-group">
            <span class="sim-label">HA Layout</span>
            <button
              type="button"
              class="sim-btn ${this._layoutMode === 'sections' ? 'active' : ''}"
              @click=${() => this.handleLayoutMode('sections')}
            >
              Sections View
            </button>
            <button
              type="button"
              class="sim-btn ${this._layoutMode === 'masonry' ? 'active' : ''}"
              @click=${() => this.handleLayoutMode('masonry')}
            >
              Masonry View
            </button>
          </div>

          ${this._layoutMode === 'sections'
            ? html`
                <div class="sim-group">
                  <span class="sim-label">Card Height</span>
                  <label class="sim-range">
                    <input
                      type="range"
                      min="4"
                      max="12"
                      step="1"
                      .value=${String(this._sectionRows)}
                      @input=${(e: Event) =>
                        this.handleSectionRows(Number((e.target as HTMLInputElement).value))}
                    />
                    <span class="mono">${this._sectionRows} rows (${sectionHeightPx}px)</span>
                  </label>
                </div>

                <div class="sim-group">
                  <span class="sim-label">Width</span>
                  ${[6, 9, 12].map(
                    (cols) => html`
                      <button
                        type="button"
                        class="sim-btn ${this._sectionColumns === cols ? 'active' : ''}"
                        @click=${() => this.handleSectionColumns(cols)}
                      >
                        ${cols}/12
                      </button>
                    `
                  )}
                </div>
              `
            : ''}

          <div class="sim-group">
            <span class="sim-label">HA Theme</span>
            <button
              type="button"
              class="sim-btn ${this._haTheme === 'dark' ? 'active' : ''}"
              @click=${() => {
                this._haTheme = 'dark';
              }}
            >
              Dark
            </button>
            <button
              type="button"
              class="sim-btn ${this._haTheme === 'light' ? 'active' : ''}"
              @click=${() => {
                this._haTheme = 'light';
              }}
            >
              Light
            </button>
          </div>

          <div class="sim-group">
            <span class="sim-label">HA Home</span>
            ${SIMULATED_HOMES.map(
              (home) => html`
                <button
                  type="button"
                  class="sim-btn ${this._selectedHomeId === home.id ? 'active' : ''}"
                  @click=${() => {
                    this._selectedHomeId = home.id;
                  }}
                >
                  ${home.label}
                </button>
              `
            )}
          </div>

          <div class="sim-group">
            <button type="button" class="sim-btn" @click=${this.handleTestLazyLoad}>
              Reset Lazy Loader
            </button>
          </div>
        </div>

        <div class="studio-grid">
          <div class="preview-canvas ${this._haTheme === 'light' ? 'ha-light' : 'ha-dark'}">
            <div class="canvas-meta">
              <span>
                Simulated Home Assistant
                ${this._layoutMode === 'sections' ? 'Sections Grid (12 cols)' : 'Masonry Column'}
              </span>
              <span class="mono">
                getGridOptions(): ${gridOptions.columns}×${gridOptions.rows} · getCardSize():
                ${masonrySize}
              </span>
            </div>

            ${this._layoutMode === 'sections'
              ? html`
                  <div class="ha-sections-grid">
                    <div
                      class="ha-section-slot"
                      style="grid-column: span ${this._sectionColumns}; height: ${sectionHeightPx}px;"
                    >
                      <lunar-tracker-card .deferLoad=${this._deferLoad}></lunar-tracker-card>
                    </div>
                  </div>
                `
              : html`
                  <div class="ha-masonry-slot">
                    <lunar-tracker-card .deferLoad=${this._deferLoad}></lunar-tracker-card>
                  </div>
                `}
          </div>

          <div class="sidebar">
            <div class="panel">
              <div class="panel-header">
                <h2 class="panel-title">Visual Card Editor</h2>
                <span class="mono" style="font-size: 0.72rem; color: #64748b;"
                  >&lt;lunar-tracker-card-editor&gt;</span
                >
              </div>
              <lunar-tracker-card-editor
                @config-changed=${this.handleEditorConfigChanged}
              ></lunar-tracker-card-editor>
            </div>

            <div class="panel">
              <div class="panel-header">
                <h2 class="panel-title">Lovelace YAML</h2>
                <button type="button" class="sim-btn" @click=${this.handleCopyYaml}>
                  ${this._copied ? 'Copied' : 'Copy YAML'}
                </button>
              </div>
              <pre class="yaml-box"><code>${yamlText}</code></pre>
            </div>
          </div>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lunar-ha-studio-page': LunarHaStudioPage;
  }
}
