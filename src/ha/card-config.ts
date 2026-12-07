export const CARD_TYPE = 'custom:lunar-tracker-card';
export const DEFAULT_CARD_LATITUDE = 37.42182;
export const DEFAULT_CARD_LONGITUDE = -122.08444;
export const DEFAULT_MAP_HEIGHT_PX = 360;
export const MIN_MAP_HEIGHT_PX = 200;
export const MAX_MAP_HEIGHT_PX = 800;

export interface HomeAssistantConfig {
  latitude?: number;
  longitude?: number;
  location_name?: string;
}

export interface HomeAssistant {
  config?: HomeAssistantConfig;
  themes?: {
    darkMode?: boolean;
  };
}

export type LunarStatusLayout = 'inline' | 'grid' | 'stacked';

export interface LunarStatusItemsConfig {
  summary: boolean;
  altitude: boolean;
  azimuth: boolean;
  illumination: boolean;
  clear_area: boolean;
  reframe: boolean;
}

export interface GridOptionsConfig {
  columns?: number | 'full';
  rows?: number | 'auto';
  min_columns?: number;
  max_columns?: number;
  min_rows?: number;
  max_rows?: number;
}

export interface LunarTrackerCardConfig {
  type?: string;
  header?: string;
  /** Fixed height in pixels (200–800) or 'auto' to fill Home Assistant Sections card height. */
  map_height?: number | 'auto';
  latitude?: number;
  longitude?: number;
  show_status?: boolean;
  status_layout?: LunarStatusLayout;
  status_items?: Partial<LunarStatusItemsConfig>;
  /** Home Assistant Sections view sizing options (preserved through visual editor). */
  grid_options?: GridOptionsConfig;
  /** Preserve additional Home Assistant card fields (e.g. layout_options, visibility, card_mod). */
  [key: string]: unknown;
}

export interface NormalizedLunarTrackerCardConfig {
  type: string;
  header: string;
  map_height: number | 'auto';
  latitude?: number;
  longitude?: number;
  show_status: boolean;
  status_layout: LunarStatusLayout;
  status_items: LunarStatusItemsConfig;
  grid_options?: GridOptionsConfig;
}

export const DEFAULT_STATUS_ITEMS: LunarStatusItemsConfig = {
  summary: true,
  altitude: true,
  azimuth: true,
  illumination: true,
  clear_area: true,
  reframe: true,
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function clampMapHeight(height: unknown): number | 'auto' {
  if (height === 'auto') {
    return 'auto';
  }
  if (typeof height === 'number' && Number.isFinite(height)) {
    return Math.round(Math.max(MIN_MAP_HEIGHT_PX, Math.min(MAX_MAP_HEIGHT_PX, height)));
  }
  if (typeof height === 'string' && height.trim() !== '') {
    const parsed = Number(height);
    if (Number.isFinite(parsed)) {
      return Math.round(Math.max(MIN_MAP_HEIGHT_PX, Math.min(MAX_MAP_HEIGHT_PX, parsed)));
    }
  }
  return DEFAULT_MAP_HEIGHT_PX;
}

export function isValidLatitude(value: unknown): value is number {
  return isFiniteNumber(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: unknown): value is number {
  return isFiniteNumber(value) && value >= -180 && value <= 180;
}

export function normalizeStatusLayout(layout: unknown): LunarStatusLayout {
  if (layout === 'grid' || layout === 'stacked' || layout === 'inline') {
    return layout;
  }
  return 'inline';
}

export function normalizeCardConfig(
  raw?: LunarTrackerCardConfig | null
): NormalizedLunarTrackerCardConfig {
  const input = raw ?? {};
  const rawItems = input.status_items ?? {};

  const status_items: LunarStatusItemsConfig = {
    summary:
      typeof rawItems.summary === 'boolean' ? rawItems.summary : DEFAULT_STATUS_ITEMS.summary,
    altitude:
      typeof rawItems.altitude === 'boolean' ? rawItems.altitude : DEFAULT_STATUS_ITEMS.altitude,
    azimuth:
      typeof rawItems.azimuth === 'boolean' ? rawItems.azimuth : DEFAULT_STATUS_ITEMS.azimuth,
    illumination:
      typeof rawItems.illumination === 'boolean'
        ? rawItems.illumination
        : DEFAULT_STATUS_ITEMS.illumination,
    clear_area:
      typeof rawItems.clear_area === 'boolean'
        ? rawItems.clear_area
        : DEFAULT_STATUS_ITEMS.clear_area,
    reframe:
      typeof rawItems.reframe === 'boolean' ? rawItems.reframe : DEFAULT_STATUS_ITEMS.reframe,
  };

  const normalized: NormalizedLunarTrackerCardConfig = {
    type: typeof input.type === 'string' && input.type.trim() ? input.type : CARD_TYPE,
    header: typeof input.header === 'string' ? input.header : 'Lunar Tracker',
    map_height: clampMapHeight(input.map_height),
    show_status: typeof input.show_status === 'boolean' ? input.show_status : true,
    status_layout: normalizeStatusLayout(input.status_layout),
    status_items,
  };

  if (isValidLatitude(input.latitude) && isValidLongitude(input.longitude)) {
    normalized.latitude = input.latitude;
    normalized.longitude = input.longitude;
  }

  if (input.grid_options && typeof input.grid_options === 'object') {
    normalized.grid_options = { ...input.grid_options };
  }

  return normalized;
}

export function hasAnyVisibleStatusItem(items: LunarStatusItemsConfig): boolean {
  return (
    items.summary ||
    items.altitude ||
    items.azimuth ||
    items.illumination ||
    items.clear_area ||
    items.reframe
  );
}

export interface ResolvedCardCoordinates {
  latitude: number;
  longitude: number;
  source: 'override' | 'hass' | 'fallback';
}

export function resolveCardCoordinates(
  config: NormalizedLunarTrackerCardConfig,
  hass?: HomeAssistant | null
): ResolvedCardCoordinates {
  if (isValidLatitude(config.latitude) && isValidLongitude(config.longitude)) {
    return {
      latitude: config.latitude,
      longitude: config.longitude,
      source: 'override',
    };
  }

  const hassLat = hass?.config?.latitude;
  const hassLng = hass?.config?.longitude;
  if (isValidLatitude(hassLat) && isValidLongitude(hassLng)) {
    return {
      latitude: hassLat,
      longitude: hassLng,
      source: 'hass',
    };
  }

  return {
    latitude: DEFAULT_CARD_LATITUDE,
    longitude: DEFAULT_CARD_LONGITUDE,
    source: 'fallback',
  };
}

export function estimateCardPixelHeight(config: NormalizedLunarTrackerCardConfig): number {
  const mapPx = config.map_height === 'auto' ? 320 : config.map_height;
  const headerPx = config.header.trim().length > 0 ? 52 : 0;
  let footerPx = 0;
  if (config.show_status && hasAnyVisibleStatusItem(config.status_items)) {
    if (config.status_layout === 'stacked') {
      footerPx = 112;
    } else if (config.status_layout === 'grid') {
      footerPx = 86;
    } else {
      footerPx = 64;
    }
  }
  return headerPx + mapPx + footerPx;
}

/**
 * Computes Home Assistant Sections layout grid options (`getGridOptions()`).
 * Each HA Section row is 56px with an 8px gap (64px pitch).
 */
export function computeCardGridOptions(
  config: NormalizedLunarTrackerCardConfig
): Required<Pick<GridOptionsConfig, 'columns' | 'min_columns' | 'min_rows' | 'max_rows'>> & {
  rows: number | 'auto';
} {
  const totalPx = estimateCardPixelHeight(config);
  const estimatedRows = Math.max(4, Math.min(14, Math.round((totalPx + 8) / 64)));
  const configuredRows = config.grid_options?.rows;
  const rows =
    typeof configuredRows === 'number' && Number.isFinite(configuredRows)
      ? Math.max(4, Math.min(16, Math.round(configuredRows)))
      : estimatedRows;

  return {
    columns: 12,
    min_columns: 4,
    rows,
    min_rows: 4,
    max_rows: 16,
  };
}

export function computeMasonryCardSize(config: NormalizedLunarTrackerCardConfig): number {
  return Math.max(4, Math.ceil(estimateCardPixelHeight(config) / 50));
}

export function getStubCardConfig(hass?: HomeAssistant | null): LunarTrackerCardConfig {
  const locationName = hass?.config?.location_name?.trim();
  return {
    type: CARD_TYPE,
    header: locationName ? `Moon Over ${locationName}` : 'Lunar Tracker',
    map_height: DEFAULT_MAP_HEIGHT_PX,
    show_status: true,
    status_layout: 'inline',
    status_items: { ...DEFAULT_STATUS_ITEMS },
  };
}

export function formatCardConfigYaml(config: LunarTrackerCardConfig): string {
  const normalized = normalizeCardConfig(config);
  const lines: string[] = [`type: ${normalized.type}`];

  if (normalized.header.length > 0) {
    const escapedHeader = normalized.header.replace(/"/g, '\\"');
    lines.push(`header: "${escapedHeader}"`);
  } else {
    lines.push('header: ""');
  }

  if (normalized.map_height === 'auto') {
    lines.push('map_height: auto');
  } else {
    lines.push(`map_height: ${normalized.map_height}`);
  }

  if (isValidLatitude(normalized.latitude) && isValidLongitude(normalized.longitude)) {
    lines.push(`latitude: ${normalized.latitude}`);
    lines.push(`longitude: ${normalized.longitude}`);
  }

  lines.push(`show_status: ${normalized.show_status}`);

  if (normalized.show_status) {
    lines.push(`status_layout: ${normalized.status_layout}`);
    lines.push('status_items:');
    lines.push(`  summary: ${normalized.status_items.summary}`);
    lines.push(`  altitude: ${normalized.status_items.altitude}`);
    lines.push(`  azimuth: ${normalized.status_items.azimuth}`);
    lines.push(`  illumination: ${normalized.status_items.illumination}`);
    lines.push(`  clear_area: ${normalized.status_items.clear_area}`);
    lines.push(`  reframe: ${normalized.status_items.reframe}`);
  }

  if (normalized.grid_options) {
    const go = normalized.grid_options;
    const goLines: string[] = [];
    if (go.columns !== undefined) goLines.push(`  columns: ${go.columns}`);
    if (go.rows !== undefined) goLines.push(`  rows: ${go.rows}`);
    if (goLines.length > 0) {
      lines.push('grid_options:');
      lines.push(...goLines);
    }
  }

  return lines.join('\n');
}
