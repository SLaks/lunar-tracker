# Lunar Tracker

Lunar Tracker is a 3D lunar sightline, phase, and urban building-obstruction visualizer packaged as:

1. **A reusable Lit web component (`<lunar-map>`)** accepting coordinates, time, and viewport parameters while emitting typed astronomical and visibility status updates via callbacks and DOM events.
2. **A lazily-loaded Home Assistant Lovelace card (`<lunar-tracker-card>`)** with a full visual editor (`<lunar-tracker-card-editor>`), automatic Home Assistant home coordinate resolution, Sections view (`grid_options`) & card-height support, and customizable status footer layouts.
3. **An interactive showcase web app** featuring a drag-resizable live demo (with browser geolocation and smooth sky timelapse playback) plus a dedicated Home Assistant Card Studio page.

---

## Screenshots

### Interactive Resizable Demo
![Lunar Tracker interactive demo showing oblique 3D buildings, smooth unobstructed street highlights, golden sightline, and phase-lit 3D Moon](docs/home-live-demo.png)

### Home Assistant Card & Visual Editor
![Lunar Tracker Home Assistant card paired with its visual card editor showing customizable header, height mode, and status footer layouts](docs/ha-card-studio.png)

### Portrait & Compact Card Framing
![Vertical portrait Home Assistant card demonstrating oblique 3D viewport-safe framing and stacked status footer](docs/portrait-card-view.png)

---

## Features

- **Real-Time & Custom-Time Lunar Ephemeris**: Computes lunar altitude, azimuth, solar direction, and illumination percentage using `suncalc` v2.
- **3D Textured Phase-Lit Moon**: Renders an interleaved WebGL 3D lunar sphere via `deck.gl` (`SimpleMeshLayer` + `MapboxOverlay`) with parallax-compensated directional sunlight so the lit limb matches Earth's true observed phase at urban zoom levels.
- **3D Building Raycasting & Smooth Vector Clear Areas**: Tests exact 3D line-of-sight intersections against extruded OpenFreeMap building footprints in a dedicated Web Worker. When blocked, `polyclip-ts` boolean shadow subtraction computes smooth, anti-aliased emerald polygons showing nearby unobstructed streets and plazas.
- **Oblique Side-Profile Viewport-Safe Camera Framing**: Closed-form camera solver prefers a three-quarter side-profile bearing (`±68°` off azimuth) so the Moon's vertical elevation angle reads clearly above buildings, guarantees an oblique 3D perspective (`pitch >= 45°`, never top-down), keeps both the observer marker and Moon inside desktop, square, and portrait viewports, and rotates bearing automatically if a foreground building occludes the initial spot.
- **Smooth Sky Timelapse, Geolocation & Coordinate Paste**: Watch the Moon arc smoothly across the sky at `1×`, `3×`, or `8×` speed with live-updating phase and shadows, snap to your device's current coordinates, or paste any string or map URL containing latitude and longitude to jump straight there.
- **Zero-Bloat Home Assistant Bundle**: Built via a separate Vite entrypoint (`dist-ha/lunar-tracker-card.js`) whose initial payload is a tiny Lit shell; MapLibre GL JS, deck.gl, luma.gl, `polyclip-ts`, and the visibility worker load dynamically on first card render with a loading indicator.
- **Home Assistant Sections & Masonry Ready**: Implements both `getGridOptions()` (Sections layout + HA's card-height row resizing) and `getCardSize()` (Masonry layout), with CSS flexbox sizing so the 3D map stretches or shrinks cleanly to fill the card height.

---

## Using `<lunar-map>` Directly

`<lunar-map>` is a self-contained Lit element (MapLibre CSS is bundled into its Shadow DOM, so no external stylesheet is required).

```html
<lunar-map id="moon"></lunar-map>

<script type="module">
  import './src/lunar-map';

  const map = document.getElementById('moon');
  map.latitude = 37.42182;
  map.longitude = -122.08444;
  map.date = null; // null = live clock, or pass a Date / ISO string / epoch ms

  // Subscribe via callback property
  map.onStatusChange = (status) => {
    console.log(status.statusText, status.altitudeDeg, status.illuminationPct);
  };

  // Or listen via standard composed CustomEvent
  map.addEventListener('lunar-status-change', (event) => {
    console.log('Event payload:', event.detail);
  });

  // Imperatively re-frame observer spot + Moon
  map.reframe(true);
</script>
```

### Properties & Attributes

| Property | Attribute | Type | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `latitude` | `latitude` | `number` | `37.42182` | Observer latitude in decimal degrees (Googleplex Building 43). |
| `longitude` | `longitude` | `number` | `-122.08444` | Observer longitude in decimal degrees. |
| `date` | — | `Date \| string \| number \| null` | `null` | Custom timestamp to simulate; `null` tracks live system time. |
| `baseZoom` | `base-zoom` | `number` | `17.5` | Baseline MapLibre zoom level before framing adjustments. |
| `autoRefreshIntervalMs` | `auto-refresh-interval-ms` | `number` | `60000` | Live refresh cadence in ms when no `date` override is set (`0` disables; automatically slows to 5 min below horizon and pauses when hidden/off-screen). |
| `controlsSafeLeftPx` | `controls-safe-left-px` | `number` | `0` | Optional left inset reserved for host overlays during framing. |
| `controlsSafeTopPx` | `controls-safe-top-px` | `number` | `0` | Optional top inset reserved for host overlays during framing. |
| `smoothPlayback` | `smooth-playback` | `boolean` | `false` | Enables jitter-free per-frame camera tracking and throttled worker updates during timelapse playback. |
| `onStatusChange` | — | `(status: LunarMapStatus) => void` | `undefined` | Callback invoked whenever astronomy or building visibility changes. |

### Public Methods & Events

- `reframe(animate?: boolean): void` — Resets manual camera-pan lock and re-frames the observer spot and Moon.
- `resize(): void` — Immediately measures the container and refreshes MapLibre / deck.gl framing.
- `getStatus(): LunarMapStatus | undefined` — Returns the latest computed status snapshot.
- Event `lunar-status-change` (`bubbles: true, composed: true`) — Emits `LunarMapStatus` on `event.detail`.

---

## Home Assistant Dashboard Card

### Installing via HACS (Recommended)

1. Open **HACS** in Home Assistant → **Frontend** → menu (`⋮`) → **Custom repositories**.
2. Add this repository URL with category **Dashboard** (Lovelace plugin).
3. Search for **Lunar Tracker Card** and click **Download**.
4. HACS downloads `lunar-tracker-card.js` along with its sibling lazily-loaded 3D engine chunks and Web Worker directly from the GitHub Release assets into `www/community/`, and automatically registers `lunar-tracker-card.js` as a dashboard resource.

### Building & Installing Manually

Build the separate Home Assistant bundle with:

```bash
npm run build:ha
```

This writes a flat, self-contained set of ES modules to `dist-ha/`:

- `dist-ha/lunar-tracker-card.js` — Lightweight card shell, visual editor, and `window.customCards` registration.
- `dist-ha/lunar-tracker-lunar-map-*.js` — Lazily-loaded 3D renderer chunk (MapLibre GL JS, deck.gl, luma.gl, `polyclip-ts`), fetched dynamically only when a card mounts.
- `dist-ha/lunar-tracker-visibility.worker-*.js` — Dedicated Web Worker for 3D raycasting and vector shadow subtraction.

Copy all files in `dist-ha/` into your Home Assistant `config/www/lunar-tracker/` folder, then register the Lovelace resource:

- **URL**: `/local/lunar-tracker/lunar-tracker-card.js`
- **Resource type**: `JavaScript Module`

### Configuration Options

All options below are configurable through the built-in **Visual Editor** (`<lunar-tracker-card-editor>`) or YAML:

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `type` | `string` | `custom:lunar-tracker-card` | Required custom card identifier. |
| `header` | `string` | `"Lunar Tracker"` | Optional header text at the top of the card stack (`""` hides header). |
| `map_height` | `number \| "auto"` | `360` | Fixed map height in pixels (`200`–`800`) for Masonry view, or `"auto"` to flex-fill Home Assistant Sections card height. |
| `latitude` | `number` | `hass.config.latitude` | Optional latitude override (`-90` to `90`). |
| `longitude` | `number` | `hass.config.longitude` | Optional longitude override (`-180` to `180`). |
| `show_status` | `boolean` | `true` | Shows or hides the status footer beneath the 3D map. |
| `status_layout` | `"inline" \| "grid" \| "stacked"` | `"inline"` | Arranges footer metrics horizontally, in an auto-fit grid, or stacked rows. |
| `status_items` | `object` | All `true` | Individual toggles for `summary`, `altitude`, `azimuth`, `illumination`, `clear_area`, and `reframe`. |
| `grid_options` | `object` | Computed from `getGridOptions()` | Standard Home Assistant Sections grid sizing (`columns`, `rows`). |

### Example YAML (Home Assistant Sections View)

```yaml
type: custom:lunar-tracker-card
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
  rows: 7
```

---

## Architecture & Engineering Design

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         Dual Vite Entrypoints                           │
├───────────────────────────────────┬─────────────────────────────────────┤
│  Showcase Web App (vite.config)   │  Home Assistant Card (vite.ha.cfg)  │
│  • Home Page + Resizable Demo     │  • dist-ha/lunar-tracker-card.js    │
│  • Dedicated HA Card Studio Page  │  • Lazy dynamic import() on render  │
└──────────────────┬────────────────┴──────────────────┬──────────────────┘
                   │                                   │
                   │                        ┌──────────▼──────────────┐
                   │                        │  <lunar-tracker-card>   │
                   │                        │  • Header               │
                   │                        │  • Lazy Map Stage       │
                   │                        │  • Configurable Footer  │
                   │                        └──────────┬──────────────┘
                   └─────────────────┬─────────────────┘
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     <lunar-map> Lit Web Component                       │
│  Inputs:  latitude, longitude, date, baseZoom, smoothPlayback           │
│  Outputs: onStatusChange(status) + 'lunar-status-change' CustomEvent    │
├─────────────────────────────────────────────────────────────────────────┤
│  1. Astronomy Engine (src/lunar.ts)                                     │
│     • SunCalc v2 moon/sun positions → East-North-Up (ENU) vectors       │
│     • Parallax-compensated directional light & near-side orientation    │
│     • Closed-form oblique (>=45°) viewport-safe camera solver           │
│  2. WebGL Renderer (src/lunar-map.ts)                                   │
│     • MapLibre GL JS (OpenFreeMap 3D buildings + AWS Terrarium DEM)     │
│     • deck.gl MapboxOverlay interleaved 3D moon sphere & sightline      │
│     • Shadow-DOM encapsulated CSS + ResizeObserver auto-reframing       │
│  3. Visibility Worker (src/visibility.ts + src/visibility.worker.ts)    │
│     • Spatial bounding-box pre-filtering before worker IPC              │
│     • 3D ray vs extruded polygon slab intersection                      │
│     • polyclip-ts boolean shadow subtraction for smooth clear zones     │
└─────────────────────────────────────────────────────────────────────────┘
```

### Core Engineering Decisions

- **Coordinate System (Local ENU)**: All 3D raycasting, camera projection, and shadow geometry operate in a local East-North-Up meter coordinate frame anchored at the observer's `(latitude, longitude)`, converting back to WGS84 only when emitting GeoJSON or deck.gl coordinates.
- **Parallax-Compensated Phase Lighting**: Because the rendered Moon sphere is placed at a close visual distance (~100–300m) for clear 3D perspective over neighborhood buildings, naive directional lighting would distort the terminator angle from an offset camera. `computeCameraAdjustedMoonAppearance()` rotates the directional light relative to the camera-to-moon viewing axis so the visible crescent/gibbous phase matches true astronomical illumination.
- **Low-End Device Optimizations**:
  - Closed-form camera horizontal framing and precomputed basis vectors avoid iterative per-frame search loops.
  - Fast AABB/height slab rejection and spatial bounding-box pre-filtering discard distant buildings/streets before structured-cloning to the Web Worker.
  - Worker caches `closestBuilding` geometry by obstacle signature and discards stale out-of-order jobs via monotonically increasing `jobId`.
  - Deck.gl layer data arrays, accessors, lighting effects, and color tuples are memoized to avoid redundant WebGL buffer uploads during 60fps camera interaction.

### Initial-Viewport Camera Framing Specification

`computeMoonFramingCamera()` in `src/lunar.ts` enforces the following 10 invariants (all covered by unit tests in `src/lunar.test.ts`):

| ID | Constraint / Spec | Guarantee |
| :--- | :--- | :--- |
| **C1** | **Three-quarter side-profile bearing (vertical angle clarity)** | Prefers `±68°` (`PREFERRED_SIDE_BEARING_OFFSET_DEG`) off the Moon's azimuth rather than head-on `0°`, so the 3D sightline sweeps diagonally across the viewport and its projected screen elevation angle increases strictly monotonically with astronomical altitude (preferring `+68°` — observer lower-right, Moon upper-left — and mirroring to `-68°` if HUD or buildings favor it). |
| **C2** | **Always oblique 3D pitch** | Camera `pitch` is always `>= 45°` (`MIN_3D_PITCH_DEG`, never top-down), smoothly ranging from `78°` near the horizon to `60°` near zenith when unoccluded. |
| **C3** | **Renderer–framer distance parity** | `computeEffectiveMoonDistanceMeters()` called by the renderer with the framed `(zoom, bearing, pitch)` matches `framing.visualDistanceMeters` exactly. |
| **C4** | **Observer strictly inside viewport** | Observer marker projects in front of the camera (`depth > 0`) with `>= 16px` margin from all viewport edges across landscape, compact, short ultrawide, square, and portrait viewports. |
| **C5** | **Full Moon disk strictly inside viewport** | Above the horizon, `moonCenter ± moonRadiusPx` projects in front of the camera with `>= 10px` margin from all viewport edges. |
| **C6** | **Vertical order, separation & legibility** | Above the horizon, `moonScreenY < originScreenY`, screen separation is `>= moonRadiusPx + 14px`, and disk radius is `>= 21.5px` (~44–80 px diameter). |
| **C7** | **Top-left HUD overlay avoidance** | When a host reserves top-left overlay insets (`controlsSafeLeftPx`, `controlsSafeTopPx`) and safe space exists, neither the observer nor the full Moon disk overlaps the HUD (shifted right on landscape; sightline midpoint centered horizontally below the HUD on portrait). |
| **C8** | **Building occlusion avoidance** | When `isCameraOccluded` is provided, searches oblique 3D bearings (ordered outward from `±68°`), pitches (`>= 45°`), and zoom so no foreground building occludes the observer, gracefully falling back to the best on-screen `>= 45°` view inside inescapable 4-wall courtyards. |
| **C9** | **Below-horizon framing continuity** | When `altitudeDeg <= 0`, keeps the observer in the HUD-safe region with oblique 3D pitch, occlusion avoidance, and the same `+68°` side-profile bearing so moonrise/moonset transitions never snap-rotate the camera. |
| **C10** | **Manual orbit safety** | `computeEffectiveMoonDistanceMeters()` bounds perspective magnification when `mLook < 0` so the Moon stays in front of the camera (`depth > 20m`) and on-screen even when orbited sideways (`±90°`) or `180°` opposite on narrow portrait screens. |

---

## Development & Scripts

All dependencies, builds, and tests use `npm`:

```bash
npm install        # Install dependencies
npm run dev        # Start Vite dev server on port 3000
npm test           # Run Vitest suite (astronomy, framing, visibility, HA card config)
npm run lint       # Run TypeScript typechecking (tsc --noEmit)
npm run build      # Build the showcase web app into dist/
npm run build:ha   # Build the lazily-loaded Home Assistant card into dist-ha/
npm run build:all  # Build both bundles
```

---

## License

Licensed under the [MIT License](LICENSE).
