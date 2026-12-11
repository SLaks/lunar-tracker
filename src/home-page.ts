import { LitElement, html, css } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import './lunar-map';
import type { LunarMap, LunarMapStatus } from './lunar-map';
import { DEFAULT_LATITUDE, DEFAULT_LONGITUDE } from './lunar-map';
import {
  formatLocalDate,
  formatLocalTime,
  parseCoordinatesFromText,
  parseLocalDateTime,
  shiftLocalDateTime,
} from './lunar';

interface LocationPreset {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

const LOCATION_PRESETS: LocationPreset[] = [
  { id: 'googleplex', label: 'Googleplex B43', lat: DEFAULT_LATITUDE, lng: DEFAULT_LONGITUDE },
  { id: 'times-sq', label: 'Times Square', lat: 40.758, lng: -73.9855 },
  { id: 'trafalgar', label: 'Trafalgar Sq', lat: 51.508, lng: -0.1281 },
];

const VIEWPORT_PRESETS = [
  { id: 'desktop', label: 'Desktop 960×540', width: 960, height: 540 },
  { id: 'square', label: 'Square 560×560', width: 560, height: 560 },
  { id: 'portrait', label: 'Portrait 390×640', width: 390, height: 640 },
];

const PLAYBACK_SPEEDS = [
  { label: '1×', minutesPerSecond: 24 },
  { label: '3×', minutesPerSecond: 72 },
  { label: '8×', minutesPerSecond: 192 },
];

const MIN_BOX_WIDTH = 300;
const MIN_BOX_HEIGHT = 280;
const MAX_BOX_HEIGHT = 760;

@customElement('lunar-home-page')
export class LunarHomePage extends LitElement {
  static styles = css`
    :host {
      display: block;
      color: #f1f5f9;
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 0 24px;
    }

    /* Hero */
    .hero {
      padding: 64px 0 40px;
      border-bottom: 1px solid #1e293b;
    }

    .hero-inner {
      max-width: 820px;
    }

    .hero h1 {
      margin: 0;
      font-size: clamp(2.25rem, 4vw, 3.6rem);
      font-weight: 600;
      line-height: 1.08;
      letter-spacing: -0.025em;
      color: #f8fafc;
      text-wrap: balance;
    }

    .hero-sub {
      margin: 18px 0 0;
      font-size: 1.06rem;
      line-height: 1.6;
      color: #94a3b8;
      max-width: 65ch;
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
      margin-top: 26px;
    }

    .btn-primary {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      border-radius: 8px;
      border: 1px solid #38bdf8;
      background: #38bdf8;
      color: #07090e;
      font-size: 0.9rem;
      font-weight: 600;
      font-family: inherit;
      text-decoration: none;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .btn-primary:hover {
      background: #7dd3fc;
      border-color: #7dd3fc;
    }

    .btn-secondary {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      border-radius: 8px;
      border: 1px solid #1e293b;
      background: #0f1420;
      color: #e2e8f0;
      font-size: 0.9rem;
      font-weight: 600;
      font-family: inherit;
      text-decoration: none;
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 140ms ease, color 140ms ease, background 140ms ease;
    }

    .btn-secondary:hover {
      border-color: #38bdf8;
      color: #ffffff;
      background: #131a29;
    }

    .hero-meta {
      margin-top: 24px;
      font-size: 0.84rem;
      color: #64748b;
      letter-spacing: 0.01em;
    }

    /* Live Demo Section */
    .section {
      padding: 56px 0;
      border-bottom: 1px solid #1e293b;
    }

    .section-header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 20px;
      flex-wrap: wrap;
      margin-bottom: 24px;
    }

    .section-title {
      margin: 0;
      font-size: clamp(1.5rem, 2.5vw, 2rem);
      font-weight: 600;
      letter-spacing: -0.02em;
      color: #f8fafc;
    }

    .section-desc {
      margin: 8px 0 0;
      font-size: 0.95rem;
      line-height: 1.55;
      color: #94a3b8;
      max-width: 66ch;
    }

    /* Control Panel ABOVE the Resizable Map */
    .control-bar {
      background: #0f1420;
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      margin-bottom: 20px;
    }

    .control-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
    }

    .control-row + .control-row {
      padding-top: 12px;
      border-top: 1px solid rgba(30, 41, 59, 0.9);
    }

    .control-group {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .group-label {
      font-size: 0.72rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #64748b;
      margin-right: 4px;
      white-space: nowrap;
    }

    .ctrl-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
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

    .ctrl-btn:hover:not(:disabled) {
      border-color: #38bdf8;
      color: #f8fafc;
    }

    .ctrl-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .ctrl-btn.active {
      background: rgba(56, 189, 248, 0.16);
      border-color: #38bdf8;
      color: #e0f2fe;
    }

    .ctrl-btn.play-active {
      background: rgba(245, 158, 11, 0.18);
      border-color: #f59e0b;
      color: #fef3c7;
    }

    .ctrl-input {
      padding: 5px 8px;
      border-radius: 7px;
      border: 1px solid #1e293b;
      background: #07090e;
      color: #f1f5f9;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 0.78rem;
      outline: none;
    }

    .ctrl-input:focus {
      border-color: #38bdf8;
    }

    .coord-input {
      width: 96px;
    }

    .paste-coord-input {
      flex: 1 1 260px;
      min-width: 220px;
      max-width: 480px;
    }

    .date-input {
      width: 130px;
    }

    .time-input {
      width: 98px;
    }

    .input-pair {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.76rem;
      color: #94a3b8;
    }

    .geo-notice {
      font-size: 0.78rem;
      color: #f59e0b;
    }

    .spacer {
      flex: 1 1 auto;
    }

    /* Resizable Stage */
    .stage-outer {
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 100%;
    }

    .resizable-shell {
      position: relative;
      display: flex;
      flex-direction: column;
      max-width: 100%;
      background: #0f1420;
      border: 1px solid #1e293b;
      border-radius: 12px;
      overflow: visible;
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.45);
    }

    .resizable-shell.resizing {
      border-color: #38bdf8;
      user-select: none;
    }

    .frame-chrome {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 14px;
      border-bottom: 1px solid #1e293b;
      background: #0f1420;
      border-radius: 12px 12px 0 0;
      font-size: 0.76rem;
      color: #94a3b8;
      flex-wrap: wrap;
    }

    .mono {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }

    .frame-dims {
      color: #e2e8f0;
    }

    .map-viewport {
      position: relative;
      flex: 1 1 auto;
      width: 100%;
      min-height: 220px;
      overflow: hidden;
      border-radius: 0 0 11px 11px;
      background: #07090e;
    }

    .map-viewport lunar-map {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }

    /* Resize Handles */
    .handle-right {
      position: absolute;
      top: 40px;
      bottom: 14px;
      right: -7px;
      width: 14px;
      cursor: ew-resize;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 5;
      touch-action: none;
    }

    .handle-right::after {
      content: '';
      width: 4px;
      height: 44px;
      border-radius: 2px;
      background: #334155;
      transition: background 140ms ease;
    }

    .handle-right:hover::after,
    .resizable-shell.resizing .handle-right::after {
      background: #38bdf8;
    }

    .handle-bottom {
      position: absolute;
      left: 14px;
      right: 14px;
      bottom: -7px;
      height: 14px;
      cursor: ns-resize;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 5;
      touch-action: none;
    }

    .handle-bottom::after {
      content: '';
      height: 4px;
      width: 44px;
      border-radius: 2px;
      background: #334155;
      transition: background 140ms ease;
    }

    .handle-bottom:hover::after,
    .resizable-shell.resizing .handle-bottom::after {
      background: #38bdf8;
    }

    .handle-corner {
      position: absolute;
      right: -8px;
      bottom: -8px;
      width: 20px;
      height: 20px;
      cursor: nwse-resize;
      z-index: 6;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      background: #131a29;
      border: 1px solid #334155;
      color: #94a3b8;
      touch-action: none;
      transition: border-color 140ms ease, color 140ms ease;
    }

    .handle-corner:hover,
    .resizable-shell.resizing .handle-corner {
      border-color: #38bdf8;
      color: #38bdf8;
    }

    /* Callback Status Strip below demo box */
    .status-strip {
      width: 100%;
      margin-top: 20px;
      padding: 14px 18px;
      border-radius: 10px;
      border: 1px solid #1e293b;
      background: #0f1420;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px 24px;
    }

    .status-headline {
      font-size: 0.92rem;
      font-weight: 600;
      color: #e2e8f0;
    }

    .status-headline.clear {
      color: #10b981;
    }

    .status-headline.obstructed {
      color: #f59e0b;
    }

    .status-headline.below {
      color: #94a3b8;
    }

    .status-readouts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px 22px;
      font-size: 0.82rem;
      color: #94a3b8;
    }

    .status-readouts strong {
      color: #f1f5f9;
      font-weight: 500;
      margin-left: 5px;
    }

    /* Home Assistant Spotlight */
    .ha-spotlight {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
      gap: 32px;
      align-items: center;
    }

    .ha-list {
      margin: 18px 0 24px;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
      color: #cbd5e1;
      font-size: 0.92rem;
      line-height: 1.5;
    }

    .ha-list li {
      display: flex;
      gap: 10px;
      align-items: baseline;
    }

    .ha-list li::before {
      content: '—';
      color: #38bdf8;
      flex-shrink: 0;
    }

    .yaml-panel {
      background: #0f1420;
      border: 1px solid #1e293b;
      border-radius: 12px;
      overflow: hidden;
    }

    .yaml-panel-head {
      padding: 10px 14px;
      border-bottom: 1px solid #1e293b;
      font-size: 0.76rem;
      color: #94a3b8;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .yaml-panel pre {
      margin: 0;
      padding: 16px;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      line-height: 1.6;
      color: #cbd5e1;
      overflow-x: auto;
    }

    /* Capabilities / Architecture Grid */
    .bento-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 18px;
    }

    .bento-item {
      background: #0f1420;
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .span-7 {
      grid-column: span 7;
    }

    .span-5 {
      grid-column: span 5;
    }

    .bento-kicker {
      font-size: 0.74rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #38bdf8;
    }

    .bento-item h3 {
      margin: 0;
      font-size: 1.12rem;
      font-weight: 600;
      color: #f8fafc;
      letter-spacing: -0.01em;
    }

    .bento-item p {
      margin: 0;
      font-size: 0.9rem;
      line-height: 1.6;
      color: #94a3b8;
    }

    /* Footer */
    .footer {
      padding: 36px 0 48px;
      color: #64748b;
      font-size: 0.84rem;
    }

    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
    }

    .footer-links a {
      color: #94a3b8;
      text-decoration: none;
    }

    .footer-links a:hover {
      color: #f1f5f9;
    }

    @media (max-width: 900px) {
      .ha-spotlight {
        grid-template-columns: 1fr;
      }
      .span-7,
      .span-5 {
        grid-column: span 12;
      }
    }

    @media (max-width: 640px) {
      .hero {
        padding: 40px 0 32px;
      }
      .section {
        padding: 40px 0;
      }
    }
  `;

  @query('lunar-map') private _lunarMap?: LunarMap;
  @query('.stage-outer') private _stageOuter?: HTMLDivElement;
  @query('.paste-coord-input') private _pasteInput?: HTMLInputElement;

  @state() private _lat = DEFAULT_LATITUDE;
  @state() private _lng = DEFAULT_LONGITUDE;
  @state() private _locating = false;
  @state() private _geoError = '';
  @state() private _showPasteCoords = false;
  @state() private _pasteCoordText = '';

  @state() private _overrideTime = false;
  @state() private _customDate = '';
  @state() private _customTime = '';
  @state() private _playingSky = false;
  @state() private _playbackSpeedIdx = 0;
  @state() private _animatedDate: Date | null = null;

  @state() private _boxWidth = 960;
  @state() private _boxHeight = 520;
  @state() private _isResizing = false;
  @state() private _status?: LunarMapStatus;

  private _playbackRafId?: number;
  private _lastFrameTimestamp = 0;
  private _resizeMode: 'right' | 'bottom' | 'corner' | null = null;
  private _resizeStartX = 0;
  private _resizeStartY = 0;
  private _resizeStartW = 960;
  private _resizeStartH = 520;

  connectedCallback(): void {
    super.connectedCallback();
    const now = new Date();
    this._customDate = formatLocalDate(now);
    this._customTime = formatLocalTime(now);
  }

  firstUpdated(): void {
    const availWidth = this._stageOuter?.clientWidth ?? window.innerWidth - 48;
    if (availWidth > 0 && availWidth < this._boxWidth) {
      this._boxWidth = Math.max(MIN_BOX_WIDTH, Math.floor(availWidth));
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopSkyPlayback();
  }

  private getEffectiveDemoDate(): Date | null {
    if (this._playingSky && this._animatedDate) {
      return this._animatedDate;
    }
    if (this._overrideTime) {
      return parseLocalDateTime(this._customDate, this._customTime) ?? new Date();
    }
    return null;
  }

  private handleSelectPreset(preset: LocationPreset): void {
    this._geoError = '';
    this._lat = preset.lat;
    this._lng = preset.lng;
  }

  private handleUseCurrentLocation(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this._geoError = 'Browser geolocation is not available in this environment.';
      return;
    }
    this._locating = true;
    this._geoError = '';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this._locating = false;
        this._lat = Number(pos.coords.latitude.toFixed(6));
        this._lng = Number(pos.coords.longitude.toFixed(6));
      },
      (err) => {
        this._locating = false;
        this._geoError =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied.'
            : 'Unable to determine your current location.';
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  private handleCoordChange(axis: 'lat' | 'lng', raw: string): void {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    if (axis === 'lat' && val >= -90 && val <= 90) {
      this._lat = val;
    } else if (axis === 'lng' && val >= -180 && val <= 180) {
      this._lng = val;
    }
  }

  private applyPastedCoordinates(rawText: string): boolean {
    const parsed = parseCoordinatesFromText(rawText);
    if (!parsed) {
      this._geoError = 'Could not find a valid latitude & longitude pair in that text.';
      return false;
    }
    this._geoError = '';
    this._lat = parsed.latitude;
    this._lng = parsed.longitude;
    this._showPasteCoords = false;
    this._pasteCoordText = '';
    return true;
  }

  private async handlePasteCoordsButtonClick(): Promise<void> {
    if (this._showPasteCoords) {
      this._showPasteCoords = false;
      this._pasteCoordText = '';
      this._geoError = '';
      return;
    }

    this._geoError = '';
    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      try {
        const clipText = await navigator.clipboard.readText();
        if (clipText && this.applyPastedCoordinates(clipText)) {
          return;
        }
        if (clipText) {
          this._pasteCoordText = clipText;
        }
      } catch {
        // Clipboard read may be blocked in sandboxed iframes; fall back cleanly to inline paste box
      }
    }

    this._showPasteCoords = true;
    await this.updateComplete;
    this._pasteInput?.focus();
    this._pasteInput?.select();
  }

  private handlePasteInputEvent(e: ClipboardEvent): void {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (pasted && parseCoordinatesFromText(pasted)) {
      e.preventDefault();
      this.applyPastedCoordinates(pasted);
    }
  }

  private handlePasteKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      this.applyPastedCoordinates(this._pasteCoordText);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this._showPasteCoords = false;
      this._pasteCoordText = '';
      this._geoError = '';
    }
  }

  private handleOverrideToggle(checked: boolean): void {
    if (!checked && this._playingSky) {
      this.stopSkyPlayback();
    }
    this._overrideTime = checked;
    if (checked && !this._customDate) {
      const now = new Date();
      this._customDate = formatLocalDate(now);
      this._customTime = formatLocalTime(now);
    }
  }

  private stepCustomTime(delta: { days?: number; hours?: number }): void {
    if (this._playingSky) {
      this.stopSkyPlayback();
    }
    this._overrideTime = true;
    const shifted = shiftLocalDateTime(this._customDate, this._customTime, delta);
    this._customDate = shifted.date;
    this._customTime = shifted.time;
  }

  private toggleSkyPlayback(): void {
    if (this._playingSky) {
      this.stopSkyPlayback();
      return;
    }
    const startDate = this._overrideTime
      ? parseLocalDateTime(this._customDate, this._customTime) ?? new Date()
      : new Date();
    this._overrideTime = true;
    this._animatedDate = startDate;
    this._customDate = formatLocalDate(startDate);
    this._customTime = formatLocalTime(startDate);
    this._playingSky = true;
    this._lastFrameTimestamp = performance.now();

    const tick = (nowTs: number) => {
      if (!this._playingSky || !this._animatedDate) return;
      const dtSec = Math.min(0.1, Math.max(0, (nowTs - this._lastFrameTimestamp) / 1000));
      this._lastFrameTimestamp = nowTs;

      const speed = PLAYBACK_SPEEDS[this._playbackSpeedIdx] ?? PLAYBACK_SPEEDS[0];
      const nextMs = this._animatedDate.getTime() + dtSec * speed.minutesPerSecond * 60 * 1000;
      const nextDate = new Date(nextMs);
      this._animatedDate = nextDate;
      this._customDate = formatLocalDate(nextDate);
      this._customTime = formatLocalTime(nextDate);

      this._playbackRafId = requestAnimationFrame(tick);
    };

    this._playbackRafId = requestAnimationFrame(tick);
  }

  private stopSkyPlayback(): void {
    this._playingSky = false;
    if (this._playbackRafId !== undefined) {
      cancelAnimationFrame(this._playbackRafId);
      this._playbackRafId = undefined;
    }
    if (this._animatedDate) {
      this._customDate = formatLocalDate(this._animatedDate);
      this._customTime = formatLocalTime(this._animatedDate);
    }
  }

  private applyViewportPreset(width: number, height: number): void {
    const maxW = Math.max(MIN_BOX_WIDTH, this._stageOuter?.clientWidth ?? 1152);
    this._boxWidth = Math.min(width, Math.floor(maxW));
    this._boxHeight = Math.max(MIN_BOX_HEIGHT, Math.min(MAX_BOX_HEIGHT, height));
  }

  private startResize(mode: 'right' | 'bottom' | 'corner', e: PointerEvent): void {
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    this._resizeMode = mode;
    this._isResizing = true;
    this._resizeStartX = e.clientX;
    this._resizeStartY = e.clientY;
    this._resizeStartW = this._boxWidth;
    this._resizeStartH = this._boxHeight;
  }

  private onResizeMove(e: PointerEvent): void {
    if (!this._resizeMode) return;
    const maxW = Math.max(MIN_BOX_WIDTH, this._stageOuter?.clientWidth ?? window.innerWidth - 48);

    if (this._resizeMode === 'right' || this._resizeMode === 'corner') {
      // Centered flex box expands symmetrically on horizontal drag for natural feel
      const deltaX = (e.clientX - this._resizeStartX) * 2;
      this._boxWidth = Math.round(
        Math.max(MIN_BOX_WIDTH, Math.min(maxW, this._resizeStartW + deltaX))
      );
    }
    if (this._resizeMode === 'bottom' || this._resizeMode === 'corner') {
      const deltaY = e.clientY - this._resizeStartY;
      this._boxHeight = Math.round(
        Math.max(MIN_BOX_HEIGHT, Math.min(MAX_BOX_HEIGHT, this._resizeStartH + deltaY))
      );
    }
  }

  private endResize(e: PointerEvent): void {
    if (!this._resizeMode) return;
    const target = e.currentTarget as HTMLElement;
    if (target.hasPointerCapture(e.pointerId)) {
      target.releasePointerCapture(e.pointerId);
    }
    this._resizeMode = null;
    this._isResizing = false;
  }

  private handleStatusChange = (status: LunarMapStatus): void => {
    this._status = status;
  };

  private navigateToHaStudio(e: Event): void {
    e.preventDefault();
    this.dispatchEvent(
      new CustomEvent('navigate-route', {
        detail: { route: 'home-assistant' },
        bubbles: true,
        composed: true,
      })
    );
  }

  private scrollToDemo(e: Event): void {
    e.preventDefault();
    this.shadowRoot?.querySelector('#demo')?.scrollIntoView({ behavior: 'smooth' });
  }

  render() {
    const effectiveDate = this.getEffectiveDemoDate();
    const aspectLabel =
      this._boxWidth > this._boxHeight * 1.12
        ? 'Landscape'
        : this._boxHeight > this._boxWidth * 1.12
          ? 'Portrait'
          : 'Square';

    const statusTone = !this._status
      ? 'below'
      : this._status.isBelowHorizon
        ? 'below'
        : this._status.isObstructed
          ? 'obstructed'
          : 'clear';

    return html`
      <section class="hero">
        <div class="container">
          <div class="hero-inner">
            <h1>See the exact 3D sightline to the Moon.</h1>
            <p class="hero-sub">
              Lunar Tracker combines real-time lunar ephemeris, 3D urban building geometry, and
              off-thread shadow subtraction into a reusable Lit web component and a lazily-loaded
              Home Assistant dashboard card.
            </p>
            <div class="hero-actions">
              <a href="#demo" class="btn-primary" @click=${this.scrollToDemo}>Try Live Demo</a>
              <a href="#/home-assistant" class="btn-secondary" @click=${this.navigateToHaStudio}>
                Open Home Assistant Card Studio →
              </a>
            </div>
            <div class="hero-meta">
              Lit Web Component · MapLibre 3D &amp; deck.gl · Web Worker Vector Shadows · Lazy Home
              Assistant Bundle
            </div>
          </div>
        </div>
      </section>

      <section class="section" id="demo">
        <div class="container">
          <div class="section-header">
            <div>
              <h2 class="section-title">Interactive Resizable Demo</h2>
              <p class="section-desc">
                Test any location, animate the Moon across the sky, and drag the frame edges to see
                how <span class="mono">&lt;lunar-map&gt;</span> keeps both the observer spot and
                phase-lit Moon unobstructed across desktop, square, and portrait viewports.
              </p>
            </div>
          </div>

          <!-- Control Panel rendered cleanly ABOVE the map -->
          <div class="control-bar">
            <div class="control-row">
              <div class="control-group">
                <span class="group-label">Location</span>
                ${LOCATION_PRESETS.map(
                  (preset) => html`
                    <button
                      type="button"
                      class="ctrl-btn ${Math.abs(this._lat - preset.lat) < 0.0002 &&
                      Math.abs(this._lng - preset.lng) < 0.0002
                        ? 'active'
                        : ''}"
                      @click=${() => this.handleSelectPreset(preset)}
                    >
                      ${preset.label}
                    </button>
                  `
                )}
                <button
                  type="button"
                  class="ctrl-btn"
                  ?disabled=${this._locating}
                  @click=${this.handleUseCurrentLocation}
                >
                  ${this._locating ? 'Locating…' : 'Use My Location'}
                </button>
                <button
                  type="button"
                  class="ctrl-btn ${this._showPasteCoords ? 'active' : ''}"
                  title="Paste any text or map URL containing latitude and longitude"
                  @click=${this.handlePasteCoordsButtonClick}
                >
                  Paste Lat/Lng
                </button>
              </div>

              <div class="control-group">
                <label class="input-pair">
                  Lat
                  <input
                    class="ctrl-input coord-input"
                    type="number"
                    step="any"
                    .value=${String(this._lat)}
                    @change=${(e: Event) =>
                      this.handleCoordChange('lat', (e.target as HTMLInputElement).value)}
                  />
                </label>
                <label class="input-pair">
                  Lng
                  <input
                    class="ctrl-input coord-input"
                    type="number"
                    step="any"
                    .value=${String(this._lng)}
                    @change=${(e: Event) =>
                      this.handleCoordChange('lng', (e.target as HTMLInputElement).value)}
                  />
                </label>
              </div>

              ${this._geoError ? html`<span class="geo-notice">${this._geoError}</span>` : ''}
            </div>

            ${this._showPasteCoords
              ? html`
                  <div class="control-row">
                    <span class="group-label">Paste Coords</span>
                    <input
                      class="ctrl-input paste-coord-input"
                      type="text"
                      placeholder="Paste any string or map URL with lat & lng (e.g. 40.6985, -73.6524)…"
                      .value=${this._pasteCoordText}
                      @input=${(e: Event) => {
                        this._pasteCoordText = (e.target as HTMLInputElement).value;
                        if (this._geoError) this._geoError = '';
                      }}
                      @paste=${this.handlePasteInputEvent}
                      @keydown=${this.handlePasteKeyDown}
                    />
                    <button
                      type="button"
                      class="ctrl-btn active"
                      @click=${() => this.applyPastedCoordinates(this._pasteCoordText)}
                    >
                      Go
                    </button>
                    <button
                      type="button"
                      class="ctrl-btn"
                      @click=${() => {
                        this._showPasteCoords = false;
                        this._pasteCoordText = '';
                        this._geoError = '';
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                `
              : ''}

            <div class="control-row">
              <div class="control-group">
                <span class="group-label">Time &amp; Sky</span>
                <button
                  type="button"
                  class="ctrl-btn ${this._playingSky ? 'play-active' : ''}"
                  @click=${this.toggleSkyPlayback}
                >
                  ${this._playingSky ? 'Pause Sky Motion' : 'Watch Moon Move'}
                </button>
                ${PLAYBACK_SPEEDS.map(
                  (spd, idx) => html`
                    <button
                      type="button"
                      class="ctrl-btn ${this._playbackSpeedIdx === idx ? 'active' : ''}"
                      @click=${() => {
                        this._playbackSpeedIdx = idx;
                      }}
                    >
                      ${spd.label}
                    </button>
                  `
                )}
                <label class="input-pair" style="margin-left: 4px; cursor: pointer;">
                  <input
                    type="checkbox"
                    .checked=${this._overrideTime}
                    @change=${(e: Event) =>
                      this.handleOverrideToggle((e.target as HTMLInputElement).checked)}
                  />
                  Override
                </label>
              </div>

              ${this._overrideTime
                ? html`
                    <div class="control-group">
                      <input
                        class="ctrl-input date-input"
                        type="date"
                        .value=${this._customDate}
                        @change=${(e: Event) => {
                          this.stopSkyPlayback();
                          this._customDate = (e.target as HTMLInputElement).value;
                        }}
                      />
                      <input
                        class="ctrl-input time-input"
                        type="time"
                        .value=${this._customTime}
                        @change=${(e: Event) => {
                          this.stopSkyPlayback();
                          this._customTime = (e.target as HTMLInputElement).value;
                        }}
                      />
                      <button
                        type="button"
                        class="ctrl-btn"
                        @click=${() => this.stepCustomTime({ days: -1 })}
                      >
                        −1d
                      </button>
                      <button
                        type="button"
                        class="ctrl-btn"
                        @click=${() => this.stepCustomTime({ days: 1 })}
                      >
                        +1d
                      </button>
                      <button
                        type="button"
                        class="ctrl-btn"
                        @click=${() => this.stepCustomTime({ hours: -1 })}
                      >
                        −1h
                      </button>
                      <button
                        type="button"
                        class="ctrl-btn"
                        @click=${() => this.stepCustomTime({ hours: 1 })}
                      >
                        +1h
                      </button>
                    </div>
                  `
                : ''}

              <span class="spacer"></span>

              <div class="control-group">
                <button
                  type="button"
                  class="ctrl-btn active"
                  @click=${() => this._lunarMap?.reframe(true)}
                >
                  ${this._status?.isBelowHorizon ? 'Frame Initial Spot' : 'Frame Spot & Moon'}
                </button>
              </div>
            </div>

            <div class="control-row">
              <div class="control-group">
                <span class="group-label">Viewport Size</span>
                ${VIEWPORT_PRESETS.map(
                  (vp) => html`
                    <button
                      type="button"
                      class="ctrl-btn ${Math.abs(this._boxWidth - vp.width) <= 4 &&
                      Math.abs(this._boxHeight - vp.height) <= 4
                        ? 'active'
                        : ''}"
                      @click=${() => this.applyViewportPreset(vp.width, vp.height)}
                    >
                      ${vp.label}
                    </button>
                  `
                )}
              </div>
            </div>
          </div>

          <!-- Resizable Demo Box -->
          <div class="stage-outer">
            <div
              class="resizable-shell ${this._isResizing ? 'resizing' : ''}"
              style="width: ${this._boxWidth}px; height: ${this._boxHeight}px;"
            >
              <div class="frame-chrome">
                <span class="mono frame-dims">
                  ${this._boxWidth} × ${this._boxHeight} px · ${aspectLabel}
                </span>
                <span>
                  ${this._playingSky && this._animatedDate
                    ? html`<span class="mono" style="color: #f59e0b;"
                        >Simulating ${this._animatedDate.toLocaleString()}</span
                      >`
                    : 'Drag right, bottom, or corner handle to resize'}
                </span>
              </div>

              <div class="map-viewport">
                <lunar-map
                  .latitude=${this._lat}
                  .longitude=${this._lng}
                  .date=${effectiveDate}
                  .smoothPlayback=${this._playingSky}
                  .controlsSafeLeftPx=${0}
                  .controlsSafeTopPx=${0}
                  .onStatusChange=${this.handleStatusChange}
                ></lunar-map>
              </div>

              <div
                class="handle-right"
                title="Drag to resize width"
                @pointerdown=${(e: PointerEvent) => this.startResize('right', e)}
                @pointermove=${this.onResizeMove}
                @pointerup=${this.endResize}
                @pointercancel=${this.endResize}
              ></div>
              <div
                class="handle-bottom"
                title="Drag to resize height"
                @pointerdown=${(e: PointerEvent) => this.startResize('bottom', e)}
                @pointermove=${this.onResizeMove}
                @pointerup=${this.endResize}
                @pointercancel=${this.endResize}
              ></div>
              <div
                class="handle-corner"
                title="Drag to resize width and height"
                @pointerdown=${(e: PointerEvent) => this.startResize('corner', e)}
                @pointermove=${this.onResizeMove}
                @pointerup=${this.endResize}
                @pointercancel=${this.endResize}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path
                    d="M9 1L1 9M9 5L5 9"
                    stroke="currentColor"
                    stroke-width="1.4"
                    stroke-linecap="round"
                  />
                </svg>
              </div>
            </div>

            <!-- Live Status Bar populated purely from <lunar-map>'s callback -->
            <div class="status-strip">
              <span class="status-headline ${statusTone}">
                ${this._status ? this._status.statusText : 'Initializing 3D lunar sightline…'}
              </span>
              <div class="status-readouts mono">
                <span>
                  ALT<strong>${this._status ? `${this._status.altitudeDeg.toFixed(1)}°` : '—'}</strong>
                </span>
                <span>
                  AZI<strong>${this._status ? `${this._status.azimuthDeg.toFixed(1)}°` : '—'}</strong>
                </span>
                <span>
                  ILLUM<strong>${this._status ? `${this._status.illuminationPct}%` : '—'}</strong>
                </span>
                <span>
                  TIME<strong>${this._status ? this._status.lastComputedLabel : '—'}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Home Assistant Callout linking to separate Studio Page -->
      <section class="section" id="home-assistant-overview">
        <div class="container">
          <div class="ha-spotlight">
            <div>
              <h2 class="section-title">Built for Home Assistant Dashboards</h2>
              <p class="section-desc">
                Drop Lunar Tracker directly into Home Assistant's Sections or Masonry dashboards.
                The dedicated HA bundle ships a lightweight shell that lazily fetches the 3D engine
                only when a card first renders.
              </p>
              <ul class="ha-list">
                <li>
                  Automatically reads <span class="mono">hass.config.latitude</span> and
                  <span class="mono">longitude</span>, with optional coordinate overrides.
                </li>
                <li>
                  Vertical stack inside <span class="mono">&lt;ha-card&gt;</span>: optional header,
                  fluid 3D map supporting HA Sections <span class="mono">grid_options</span> /
                  card-height, and a hideable, customizable status footer.
                </li>
                <li>
                  Includes a full visual editor to configure header text, map height, location,
                  status fields, and footer layout (<span class="mono">inline</span>,
                  <span class="mono">grid</span>, or <span class="mono">stacked</span>).
                </li>
              </ul>
              <a href="#/home-assistant" class="btn-primary" @click=${this.navigateToHaStudio}>
                Open Home Assistant Card Studio →
              </a>
            </div>

            <div class="yaml-panel">
              <div class="yaml-panel-head">
                <span>Lovelace YAML Example</span>
                <span class="mono">custom:lunar-tracker-card</span>
              </div>
              <pre><code>type: custom:lunar-tracker-card
header: "Moon Over Home"
map_height: auto
show_status: true
status_layout: inline
status_items:
  summary: true
  altitude: true
  azimuth: true
  illumination: true
  clear_area: true
  reframe: true
grid_options:
  columns: 12
  rows: 7</code></pre>
            </div>
          </div>
        </div>
      </section>

      <!-- Capabilities & Architecture -->
      <section class="section" id="capabilities">
        <div class="container">
          <div class="section-header" id="architecture">
            <div>
              <h2 class="section-title">Capabilities &amp; Architecture</h2>
              <p class="section-desc">
                Engineered to stay smooth and accurate on low-end devices without sacrificing
                astronomical precision or geometric clarity.
              </p>
            </div>
          </div>

          <div class="bento-grid">
            <article class="bento-item span-7">
              <span class="bento-kicker">Off-Thread Visibility Engine</span>
              <h3>3D Building Raycasting &amp; Smooth Vector Clear Areas</h3>
              <p>
                A dedicated Web Worker extracts nearby 3D building footprints and street corridors,
                tests exact 3D sightline ray intersections toward the Moon, and uses
                <span class="mono">polyclip-ts</span> boolean shadow subtraction to emit crisp,
                anti-aliased vector polygons along sidewalks and plazas where the sky opens up.
              </p>
            </article>

            <article class="bento-item span-5">
              <span class="bento-kicker">Astronomical Optics</span>
              <h3>Parallax-Compensated Lunar Phase</h3>
              <p>
                Real SunCalc v2 ephemeris vectors drive a textured 3D lunar sphere interleaved via
                deck.gl. Directional sunlight is compensated for camera-to-moon parallax so the
                illuminated limb always reflects Earth's true observed phase.
              </p>
            </article>

            <article class="bento-item span-5">
              <span class="bento-kicker">Camera Solver</span>
              <h3>Oblique Viewport-Safe Framing</h3>
              <p>
                A closed-form camera solver maintains an oblique 3D perspective (never top-down),
                keeps both the observer spot and Moon inside the viewport on portrait or desktop
                screens, and shifts bearing automatically if a foreground building blocks the spot.
              </p>
            </article>

            <article class="bento-item span-7">
              <span class="bento-kicker">Modular Web Component</span>
              <h3>Reusable <span class="mono">&lt;lunar-map&gt;</span> &amp; Lazy HA Splitting</h3>
              <p>
                The core renderer is a standalone Lit element accepting location and time
                properties and emitting typed <span class="mono">LunarMapStatus</span> snapshots via
                callbacks and composed DOM events. A separate Vite build packages the Home Assistant
                card shell separately from the WebGL chunk for near-zero dashboard startup cost.
              </p>
            </article>
          </div>
        </div>
      </section>

      <footer class="footer">
        <div class="container footer-inner">
          <span>Lunar Tracker · Built with Lit, MapLibre GL JS, deck.gl &amp; SunCalc v2</span>
          <div class="footer-links">
            <a href="#demo" @click=${this.scrollToDemo}>Live Demo</a>
            <a href="#/home-assistant" @click=${this.navigateToHaStudio}>Home Assistant Studio</a>
            <a href="#architecture">Architecture</a>
          </div>
        </div>
      </footer>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lunar-home-page': LunarHomePage;
  }
}
