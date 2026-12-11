import { describe, expect, it } from 'vitest';
import * as SunCalc from 'suncalc';
import {
  azimuthAltitudeToEnu,
  calculateMoonAndSunState,
  computeCameraAdjustedMoonAppearance,
  computeCameraGeometryEnu,
  computeClearMoonRadiusMeters,
  computeEffectiveMoonDistanceMeters,
  computeIlluminationPct,
  computeMoonFramingCamera,
  computeSafeViewportRegion,
  computeScaleForZoom,
  formatLocalDate,
  formatLocalTime,
  formatLunarStatusText,
  getMetersPerPixel,
  MIN_3D_PITCH_DEG,
  MIN_SIDE_PROFILE_OFFSET_DEG,
  parseCoordinatesFromText,
  parseLocalDateTime,
  PREFERRED_SIDE_BEARING_OFFSET_DEG,
  projectEnuPointToViewport,
  resolveDateInput,
  shiftLocalDateTime,
  Vec3,
} from './lunar';
import {
  BuildingPrismLngLat,
  createCameraOcclusionChecker,
  getMetersPerDegLng,
  localMetersToLngLat,
} from './visibility';

const WEST_HEMPSTEAD_LAT = 40.698494344692065;
const WEST_HEMPSTEAD_LNG = -73.65235043043303;

describe('calculateMoonAndSunState with hardcoded input times', () => {
  it('places the moon aligned with the sun during the 2024-04-08 total solar eclipse in Dallas, TX', () => {
    const eclipseTime = new Date('2024-04-08T18:42:00Z');
    const dallasLat = 32.7767;
    const dallasLng = -96.7970;

    const state = calculateMoonAndSunState({
      date: eclipseTime,
      lat: dallasLat,
      lng: dallasLng,
      zoom: 11,
    });
    const sunPos = SunCalc.getPosition(eclipseTime, dallasLat, dallasLng);

    // Moon & sun align in the SSW sky (~64.6° altitude, ~187.6° azimuth)
    expect(state.altitudeDeg).toBeCloseTo(64.6391, 2);
    expect(state.azimuthDeg).toBeCloseTo(187.6424, 2);
    expect(Math.abs(state.altitudeDeg - sunPos.altitude)).toBeLessThan(0.05);
    expect(Math.abs(state.azimuthDeg - sunPos.azimuth)).toBeLessThan(0.05);
    expect(state.isBelowHorizon).toBe(false);

    // Azimuth ~187.6° (SSW) places target slightly South and slightly West of observer
    expect(state.targetLat).toBeCloseTo(32.719498, 5);
    expect(state.targetLng).toBeCloseTo(-96.806129, 5);
    expect(state.targetLat).toBeLessThan(dallasLat);
    expect(state.targetLng).toBeLessThan(dallasLng);
    expect(state.targetZ).toBeCloseTo(13554.42, 1);
  });

  it('returns below-horizon ESE position for West Hempstead on 2026-11-15T16:43:12Z', () => {
    const date = new Date('2026-11-15T16:43:12Z');

    const state = calculateMoonAndSunState({
      date,
      lat: WEST_HEMPSTEAD_LAT,
      lng: WEST_HEMPSTEAD_LNG,
      zoom: 17.5,
    });

    // ~115.9° (ESE) and -3.04° below the horizon just before moonrise
    expect(state.altitudeDeg).toBeCloseTo(-3.0428, 2);
    expect(state.azimuthDeg).toBeCloseTo(115.9104, 2);
    expect(state.isBelowHorizon).toBe(true);

    // ESE means East (+lng) and South (-lat), with negative Z below ground=0
    expect(state.targetLng).toBeCloseTo(-73.650587, 5);
    expect(state.targetLat).toBeCloseTo(40.697845, 5);
    expect(state.targetLng).toBeGreaterThan(WEST_HEMPSTEAD_LNG);
    expect(state.targetLat).toBeLessThan(WEST_HEMPSTEAD_LAT);
    expect(state.targetZ).toBeCloseTo(-8.80, 1);
  });

  it('returns above-horizon southern position for West Hempstead on 2026-11-15T22:00:00Z', () => {
    const date = new Date('2026-11-15T22:00:00Z');

    const state = calculateMoonAndSunState({
      date,
      lat: WEST_HEMPSTEAD_LAT,
      lng: WEST_HEMPSTEAD_LNG,
      zoom: 17.5,
    });

    expect(state.altitudeDeg).toBeCloseTo(28.1984, 2);
    expect(state.azimuthDeg).toBeCloseTo(182.4784, 2);
    expect(state.isBelowHorizon).toBe(false);

    // Nearly due South (182.5°): targetLat < observerLat, slightly West of observerLng
    expect(state.targetLng).toBeCloseTo(-73.652425, 5);
    expect(state.targetLat).toBeCloseTo(40.697184, 5);
    expect(state.targetLat).toBeLessThan(WEST_HEMPSTEAD_LAT);
    expect(state.targetZ).toBeCloseTo(78.31, 1);
  });

  it('returns high SSW position for West Hempstead on 2026-11-24T05:00:00Z', () => {
    const date = new Date('2026-11-24T05:00:00Z');

    const state = calculateMoonAndSunState({
      date,
      lat: WEST_HEMPSTEAD_LAT,
      lng: WEST_HEMPSTEAD_LNG,
      zoom: 14,
    });

    expect(state.altitudeDeg).toBeCloseTo(70.3255, 2);
    expect(state.azimuthDeg).toBeCloseTo(214.8329, 2);
    expect(state.isBelowHorizon).toBe(false);
    expect(state.targetLng).toBeCloseTo(-73.656623, 5);
    expect(state.targetLat).toBeCloseTo(40.693840, 5);
    expect(state.targetZ).toBeCloseTo(1765.54, 1);
  });

  it('returns below-horizon SW position for London on 2026-06-28T03:00:00Z', () => {
    const date = new Date('2026-06-28T03:00:00Z');
    const londonLat = 51.5074;
    const londonLng = -0.1278;

    const state = calculateMoonAndSunState({
      date,
      lat: londonLat,
      lng: londonLng,
      zoom: 12,
    });

    expect(state.altitudeDeg).toBeCloseTo(-8.7951, 2);
    expect(state.azimuthDeg).toBeCloseTo(235.4861, 2);
    expect(state.isBelowHorizon).toBe(true);
    expect(state.targetLng).toBeCloseTo(-0.215945, 5);
    expect(state.targetLat).toBeCloseTo(51.469675, 5);
    expect(state.targetZ).toBeCloseTo(-1146.76, 1);
  });

  it('offsets targetZ by groundElevation without changing horizontal coordinates', () => {
    const date = new Date('2026-11-15T22:00:00Z');
    const flat = calculateMoonAndSunState({
      date,
      lat: WEST_HEMPSTEAD_LAT,
      lng: WEST_HEMPSTEAD_LNG,
      zoom: 17.5,
      groundElevation: 0,
    });
    const elevated = calculateMoonAndSunState({
      date,
      lat: WEST_HEMPSTEAD_LAT,
      lng: WEST_HEMPSTEAD_LNG,
      zoom: 17.5,
      groundElevation: 42.5,
    });

    expect(elevated.targetLat).toBe(flat.targetLat);
    expect(elevated.targetLng).toBe(flat.targetLng);
    expect(elevated.targetZ).toBeCloseTo(flat.targetZ + 42.5, 6);
  });

  it('produces a unit sunLightDirection pointing opposite the sun vector', () => {
    const date = new Date('2026-11-15T16:43:12Z');
    const state = calculateMoonAndSunState({
      date,
      lat: WEST_HEMPSTEAD_LAT,
      lng: WEST_HEMPSTEAD_LNG,
      zoom: 17.5,
    });

    const [lx, ly, lz] = state.sunLightDirection;
    const magnitude = Math.hypot(lx, ly, lz);
    expect(magnitude).toBeCloseTo(1, 6);

    // At 16:43Z (~11:43 EST) in NY, the sun is in the South (+Z up, -Y north),
    // so sunlight travels North (+Y) and downward (-Z)
    expect(ly).toBeGreaterThan(0.5);
    expect(lz).toBeLessThan(-0.4);
  });
});

describe('azimuthAltitudeToEnu', () => {
  it('maps North=0°, East=90°, South=180°, West=270° and Zenith=90° accurately', () => {
    const [nE, nN, nU] = azimuthAltitudeToEnu(0, 0, 100);
    expect(nE).toBeCloseTo(0, 6);
    expect(nN).toBeCloseTo(100, 6);
    expect(nU).toBeCloseTo(0, 6);

    const [eE, eN, eU] = azimuthAltitudeToEnu(90, 0, 100);
    expect(eE).toBeCloseTo(100, 6);
    expect(eN).toBeCloseTo(0, 6);
    expect(eU).toBeCloseTo(0, 6);

    const [sE, sN, sU] = azimuthAltitudeToEnu(180, 0, 100);
    expect(sE).toBeCloseTo(0, 6);
    expect(sN).toBeCloseTo(-100, 6);
    expect(sU).toBeCloseTo(0, 6);

    const [wE, wN, wU] = azimuthAltitudeToEnu(270, 0, 100);
    expect(wE).toBeCloseTo(-100, 6);
    expect(wN).toBeCloseTo(0, 6);
    expect(wU).toBeCloseTo(0, 6);

    const [zE, zN, zU] = azimuthAltitudeToEnu(45, 90, 100);
    expect(zE).toBeCloseTo(0, 6);
    expect(zN).toBeCloseTo(0, 6);
    expect(zU).toBeCloseTo(100, 6);
  });
});

describe('computeScaleForZoom', () => {
  it('clamps scaleFactor at 1 for zoom <= 11 and halves per zoom level above 11', () => {
    expect(computeScaleForZoom(8)).toEqual({
      scaleFactor: 1,
      visualDistanceMeters: 15000,
      moonRadius: 600,
    });
    expect(computeScaleForZoom(11)).toEqual({
      scaleFactor: 1,
      visualDistanceMeters: 15000,
      moonRadius: 600,
    });
    expect(computeScaleForZoom(13)).toEqual({
      scaleFactor: 0.25,
      visualDistanceMeters: 3750,
      moonRadius: 150,
    });
  });
});

describe('local date/time formatting and parsing', () => {
  it('formats local date and time without UTC day-shift', () => {
    const lateEvening = new Date(2026, 10, 15, 23, 45); // Nov 15, 2026 23:45 local
    expect(formatLocalDate(lateEvening)).toBe('2026-11-15');
    expect(formatLocalTime(lateEvening)).toBe('23:45');
  });

  it('parses valid local date/time strings and rejects invalid inputs', () => {
    const parsed = parseLocalDateTime('2026-11-15', '08:05');
    expect(parsed).not.toBeNull();
    expect(parsed!.getFullYear()).toBe(2026);
    expect(parsed!.getMonth()).toBe(10);
    expect(parsed!.getDate()).toBe(15);
    expect(parsed!.getHours()).toBe(8);
    expect(parsed!.getMinutes()).toBe(5);

    expect(parseLocalDateTime('', '08:05')).toBeNull();
    expect(parseLocalDateTime('2026-11-15', '')).toBeNull();
    expect(parseLocalDateTime('invalid', '08:05')).toBeNull();
  });
});

describe('parseCoordinatesFromText', () => {
  it('extracts latitude and longitude from plain, labeled, and arbitrary strings', () => {
    expect(parseCoordinatesFromText('37.42182, -122.08444')).toEqual({
      latitude: 37.42182,
      longitude: -122.08444,
    });
    expect(parseCoordinatesFromText('40.698494344692065 -73.65235043043303')).toEqual({
      latitude: 40.698494344692065,
      longitude: -73.65235043043303,
    });
    expect(parseCoordinatesFromText('lat: 51.5074, lng: -0.1278')).toEqual({
      latitude: 51.5074,
      longitude: -0.1278,
    });
    expect(parseCoordinatesFromText('foo 48.8566 bar 2.3522 baz')).toEqual({
      latitude: 48.8566,
      longitude: 2.3522,
    });
    expect(parseCoordinatesFromText('40.7128, −74.0060')).toEqual({
      latitude: 40.7128,
      longitude: -74.006,
    });
  });

  it('prefers decimal coordinate pairs over leading integers and parses map URLs', () => {
    expect(parseCoordinatesFromText('Building 43: 37.42182, -122.08444')).toEqual({
      latitude: 37.42182,
      longitude: -122.08444,
    });
    expect(
      parseCoordinatesFromText('https://www.google.com/maps/place/Empire/@40.7484405,-73.9856644,17z')
    ).toEqual({
      latitude: 40.7484405,
      longitude: -73.9856644,
    });
    expect(parseCoordinatesFromText('https://maps.google.com/?q=35.658581,139.745433')).toEqual({
      latitude: 35.658581,
      longitude: 139.745433,
    });
  });

  it('honors N/S/E/W cardinal directions and integer coordinates', () => {
    expect(parseCoordinatesFromText('37.42182° N, 122.08444° W')).toEqual({
      latitude: 37.42182,
      longitude: -122.08444,
    });
    expect(parseCoordinatesFromText('33.8688° S, 151.2093° E')).toEqual({
      latitude: -33.8688,
      longitude: 151.2093,
    });
    expect(parseCoordinatesFromText('40, -73')).toEqual({
      latitude: 40,
      longitude: -73,
    });
  });

  it('returns null when fewer than two numbers or no valid lat/lng range exist', () => {
    expect(parseCoordinatesFromText('')).toBeNull();
    expect(parseCoordinatesFromText('no coordinates here')).toBeNull();
    expect(parseCoordinatesFromText('only one number 37.42')).toBeNull();
    expect(parseCoordinatesFromText('95.5, 200.1')).toBeNull();
  });
});

describe('computeMoonFramingCamera', () => {
  const METERS_PER_DEG_LAT = 111320;
  const EARTH_CIRC = 40075000;

  function toCenterEnu(
    observerLat: number,
    observerLng: number,
    centerLat: number,
    centerLng: number
  ): Vec3 {
    const metersPerDegLng = (EARTH_CIRC * Math.cos((observerLat * Math.PI) / 180)) / 360;
    return [
      (centerLng - observerLng) * metersPerDegLng,
      (centerLat - observerLat) * METERS_PER_DEG_LAT,
      0,
    ];
  }

  it('never uses a top-down pitch and keeps both spot and full moon disk strictly on screen across landscape, portrait, square, and ultrawide viewports', () => {
    const altitudes = [1, 5, 15, 35, 65, 88];
    const azimuths = [0, 60, 135, 180, 245, 315];
    const viewports = [
      { name: 'desktop landscape', width: 1280, height: 800, hudLeft: 280, hudTop: 310 },
      { name: 'compact landscape', width: 640, height: 500, hudLeft: 260, hudTop: 300 },
      { name: 'short ultrawide', width: 1400, height: 420, hudLeft: 280, hudTop: 310 },
      { name: 'square', width: 600, height: 600, hudLeft: 260, hudTop: 300 },
      { name: 'tablet portrait', width: 768, height: 1024, hudLeft: 280, hudTop: 330 },
      { name: 'medium portrait', width: 500, height: 900, hudLeft: 260, hudTop: 320 },
      { name: 'mobile portrait', width: 390, height: 844, hudLeft: 250, hudTop: 310 },
      { name: 'narrow mobile portrait w/ override open', width: 360, height: 740, hudLeft: 245, hudTop: 360 },
    ];

    for (const vp of viewports) {
      const region = computeSafeViewportRegion({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        controlsSafeLeftPx: vp.hudLeft,
        controlsSafeTopPx: vp.hudTop,
      });

      for (const altitudeDeg of altitudes) {
        for (const azimuthDeg of azimuths) {
          const framing = computeMoonFramingCamera({
            observerLat: WEST_HEMPSTEAD_LAT,
            observerLng: WEST_HEMPSTEAD_LNG,
            altitudeDeg,
            azimuthDeg,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
            controlsSafeLeftPx: vp.hudLeft,
            controlsSafeTopPx: vp.hudTop,
          });

          // Constraint 1: Initial view is NEVER top-down (always oblique 3D >= 45°)
          expect(framing.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);

          // Constraint 2: Renderer's effective moon distance matches framing exactly
          const renderedDistance = computeEffectiveMoonDistanceMeters({
            lat: WEST_HEMPSTEAD_LAT,
            zoom: framing.zoom,
            altitudeDeg,
            azimuthDeg,
            bearingDeg: framing.bearing,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
            pitchDeg: framing.pitch,
            controlsSafeLeftPx: vp.hudLeft,
            controlsSafeTopPx: vp.hudTop,
          });
          expect(renderedDistance).toBeCloseTo(framing.visualDistanceMeters, 6);

          const centerEnu = toCenterEnu(
            WEST_HEMPSTEAD_LAT,
            WEST_HEMPSTEAD_LNG,
            framing.centerLat,
            framing.centerLng
          );
          const moonEnu = azimuthAltitudeToEnu(azimuthDeg, altitudeDeg, framing.visualDistanceMeters);

          const originProj = projectEnuPointToViewport({
            pointEnu: [0, 0, 0],
            centerEnu,
            bearingDeg: framing.bearing,
            pitchDeg: framing.pitch,
            zoom: framing.zoom,
            lat: WEST_HEMPSTEAD_LAT,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
          });
          const moonProj = projectEnuPointToViewport({
            pointEnu: moonEnu,
            centerEnu,
            bearingDeg: framing.bearing,
            pitchDeg: framing.pitch,
            zoom: framing.zoom,
            lat: WEST_HEMPSTEAD_LAT,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
          });

          const { focalLengthPx } = computeCameraGeometryEnu({
            centerEnu,
            bearingDeg: framing.bearing,
            pitchDeg: framing.pitch,
            zoom: framing.zoom,
            lat: WEST_HEMPSTEAD_LAT,
            viewportHeight: vp.height,
          });
          const moonRadiusPx = (framing.moonRadiusMeters / moonProj.depthMeters) * focalLengthPx;

          expect(originProj.inFront).toBe(true);
          expect(moonProj.inFront).toBe(true);

          // Constraint 3: Initial spot sits strictly inside viewport
          expect(originProj.screenX).toBeGreaterThanOrEqual(16);
          expect(originProj.screenX).toBeLessThanOrEqual(vp.width - 16);
          expect(originProj.screenY).toBeGreaterThanOrEqual(16);
          expect(originProj.screenY).toBeLessThanOrEqual(vp.height - 16);

          // Constraint 4: Full moon disk (center +/- pixel radius) sits strictly inside viewport
          expect(moonProj.screenX - moonRadiusPx).toBeGreaterThanOrEqual(10);
          expect(moonProj.screenX + moonRadiusPx).toBeLessThanOrEqual(vp.width - 10);
          expect(moonProj.screenY - moonRadiusPx).toBeGreaterThanOrEqual(10);
          expect(moonProj.screenY + moonRadiusPx).toBeLessThanOrEqual(vp.height - 10);

          // Constraint 5: Moon appears above initial spot, does not overlap it, and is large enough to read
          expect(moonProj.screenY).toBeLessThan(originProj.screenY);
          const sepPx = Math.hypot(
            moonProj.screenX - originProj.screenX,
            moonProj.screenY - originProj.screenY
          );
          expect(sepPx).toBeGreaterThanOrEqual(moonRadiusPx + 14);
          expect(moonRadiusPx).toBeGreaterThanOrEqual(21.5);

          // Constraint 6: Clear of the top-left HUD controls panel whenever safe space exists
          if (region.hudAvoidanceActive) {
            const moonOverlapsHud =
              moonProj.screenX - moonRadiusPx < vp.hudLeft + 4 &&
              moonProj.screenY - moonRadiusPx < vp.hudTop + 4;
            const originOverlapsHud =
              originProj.screenX - 8 < vp.hudLeft + 4 &&
              originProj.screenY - 8 < vp.hudTop + 4;
            expect(moonOverlapsHud).toBe(false);
            expect(originOverlapsHud).toBe(false);
          }
        }
      }
    }
  });

  it('C1: uses a three-quarter side-profile bearing so vertical elevation angle increases monotonically on screen instead of foreshortening vertically', () => {
    const viewports = [
      { name: 'desktop landscape', width: 1280, height: 800, hudLeft: 0, hudTop: 0 },
      { name: 'ha card landscape', width: 640, height: 420, hudLeft: 0, hudTop: 0 },
      { name: 'portrait card', width: 390, height: 640, hudLeft: 0, hudTop: 0 },
    ];

    const smallestBearingDiff = (a: number, b: number): number => {
      const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
      return diff;
    };

    for (const vp of viewports) {
      const testAltitudes = [10, 30, 55, 80];
      const screenElevationAngles: number[] = [];

      for (const altitudeDeg of testAltitudes) {
        const azimuthDeg = 185;
        const framing = computeMoonFramingCamera({
          observerLat: WEST_HEMPSTEAD_LAT,
          observerLng: WEST_HEMPSTEAD_LNG,
          altitudeDeg,
          azimuthDeg,
          viewportWidth: vp.width,
          viewportHeight: vp.height,
          controlsSafeLeftPx: vp.hudLeft,
          controlsSafeTopPx: vp.hudTop,
        });

        // Camera bearing is offset by the preferred side-profile angle (±68°), never head-on (0°)
        const offAzimuth = smallestBearingDiff(framing.bearing, azimuthDeg);
        expect(offAzimuth).toBeGreaterThanOrEqual(MIN_SIDE_PROFILE_OFFSET_DEG);
        expect(offAzimuth).toBeCloseTo(PREFERRED_SIDE_BEARING_OFFSET_DEG, 0);

        const centerEnu = toCenterEnu(
          WEST_HEMPSTEAD_LAT,
          WEST_HEMPSTEAD_LNG,
          framing.centerLat,
          framing.centerLng
        );
        const moonEnu = azimuthAltitudeToEnu(azimuthDeg, altitudeDeg, framing.visualDistanceMeters);
        const originProj = projectEnuPointToViewport({
          pointEnu: [0, 0, 0],
          centerEnu,
          bearingDeg: framing.bearing,
          pitchDeg: framing.pitch,
          zoom: framing.zoom,
          lat: WEST_HEMPSTEAD_LAT,
          viewportWidth: vp.width,
          viewportHeight: vp.height,
        });
        const moonProj = projectEnuPointToViewport({
          pointEnu: moonEnu,
          centerEnu,
          bearingDeg: framing.bearing,
          pitchDeg: framing.pitch,
          zoom: framing.zoom,
          lat: WEST_HEMPSTEAD_LAT,
          viewportWidth: vp.width,
          viewportHeight: vp.height,
        });

        const dx = Math.abs(moonProj.screenX - originProj.screenX);
        const dy = originProj.screenY - moonProj.screenY; // positive = moon above observer
        expect(dy).toBeGreaterThan(0);

        // Non-zenith moons must sweep clearly horizontally (never a straight vertical line!)
        if (altitudeDeg <= 55) {
          expect(dx).toBeGreaterThan(40);
        }

        const screenElevationDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        screenElevationAngles.push(screenElevationDeg);
      }

      // Projected screen elevation angle rises strictly monotonically from low -> mid -> high -> near-zenith
      for (let i = 1; i < screenElevationAngles.length; i++) {
        expect(screenElevationAngles[i]).toBeGreaterThan(screenElevationAngles[i - 1] + 5);
      }
      // Low moon (10°) appears genuinely shallow (< 30° on screen) while high moon (80°) appears steep (> 70°)
      expect(screenElevationAngles[0]).toBeLessThan(30);
      expect(screenElevationAngles[screenElevationAngles.length - 1]).toBeGreaterThan(70);
    }
  });

  it('C7: centers the framed sightline midpoint below the HUD on portrait screens while preserving diagonal elevation angle', () => {
    const width = 390;
    const height = 844;
    const controlsSafeLeftPx = 250;
    const controlsSafeTopPx = 310;
    const framing = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: 30,
      azimuthDeg: 185,
      viewportWidth: width,
      viewportHeight: height,
      controlsSafeLeftPx,
      controlsSafeTopPx,
    });

    const centerEnu = toCenterEnu(
      WEST_HEMPSTEAD_LAT,
      WEST_HEMPSTEAD_LNG,
      framing.centerLat,
      framing.centerLng
    );
    const moonEnu = azimuthAltitudeToEnu(185, 30, framing.visualDistanceMeters);
    const originProj = projectEnuPointToViewport({
      pointEnu: [0, 0, 0],
      centerEnu,
      bearingDeg: framing.bearing,
      pitchDeg: framing.pitch,
      zoom: framing.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });
    const moonProj = projectEnuPointToViewport({
      pointEnu: moonEnu,
      centerEnu,
      bearingDeg: framing.bearing,
      pitchDeg: framing.pitch,
      zoom: framing.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });

    // Sightline midpoint is horizontally centered near 195px (never shoved right of 250px),
    // both endpoints sit cleanly below the 310px HUD, and horizontal spread makes elevation readable
    const midpointX = (originProj.screenX + moonProj.screenX) * 0.5;
    expect(Math.abs(midpointX - width * 0.5)).toBeLessThan(20);
    expect(Math.abs(moonProj.screenX - originProj.screenX)).toBeGreaterThan(40);
    expect(moonProj.screenY).toBeGreaterThan(controlsSafeTopPx + 20);
    expect(originProj.screenY).toBeGreaterThan(controlsSafeTopPx + 20);
  });

  it('shifts the framed sightline to the right of the top-left HUD panel on landscape viewports', () => {
    const width = 640;
    const height = 540;
    const controlsSafeLeftPx = 280;
    const framing = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: 35,
      azimuthDeg: 185,
      viewportWidth: width,
      viewportHeight: height,
      controlsSafeLeftPx,
    });

    const centerEnu = toCenterEnu(
      WEST_HEMPSTEAD_LAT,
      WEST_HEMPSTEAD_LNG,
      framing.centerLat,
      framing.centerLng
    );
    const moonEnu = azimuthAltitudeToEnu(185, 35, framing.visualDistanceMeters);
    const moonProj = projectEnuPointToViewport({
      pointEnu: moonEnu,
      centerEnu,
      bearingDeg: framing.bearing,
      pitchDeg: framing.pitch,
      zoom: framing.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });

    // Moon center sits well to the right of the 280px controls panel
    expect(moonProj.screenX).toBeGreaterThan(controlsSafeLeftPx + 60);
  });

  it('keeps the moon on screen and in front of the camera even when rotated sideways or 180° opposite on portrait', () => {
    const width = 375;
    const height = 812;
    const azimuthDeg = 180;
    const altitudeDeg = 20;

    for (const bearingOffset of [0, 45, 90, 135, 180, -90]) {
      const bearingDeg = (azimuthDeg + bearingOffset + 360) % 360;
      const dist = computeEffectiveMoonDistanceMeters({
        lat: WEST_HEMPSTEAD_LAT,
        zoom: 17.5,
        altitudeDeg,
        azimuthDeg,
        bearingDeg,
        viewportWidth: width,
        viewportHeight: height,
        pitchDeg: 62,
        controlsSafeLeftPx: 250,
        controlsSafeTopPx: 310,
      });

      const moonEnu = azimuthAltitudeToEnu(azimuthDeg, altitudeDeg, dist);
      // Camera centered on the midpoint between origin and moon stays strictly inside screen
      const midEnu: Vec3 = [moonEnu[0] * 0.5, moonEnu[1] * 0.5, 0];
      const moonProj = projectEnuPointToViewport({
        pointEnu: moonEnu,
        centerEnu: midEnu,
        bearingDeg,
        pitchDeg: 62,
        zoom: 17.5,
        lat: WEST_HEMPSTEAD_LAT,
        viewportWidth: width,
        viewportHeight: height,
      });

      expect(moonProj.inFront).toBe(true);
      expect(moonProj.depthMeters).toBeGreaterThan(20);
      expect(moonProj.screenX).toBeGreaterThan(20);
      expect(moonProj.screenX).toBeLessThan(width - 20);
      expect(moonProj.screenY).toBeGreaterThan(20);
      expect(moonProj.screenY).toBeLessThan(height - 20);
    }
  });

  it('frames below-horizon initial spot in oblique 3D clear of the HUD on portrait screens', () => {
    const width = 390;
    const height = 844;
    const controlsSafeLeftPx = 250;
    const controlsSafeTopPx = 360;
    const framing = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: -12,
      azimuthDeg: 140,
      viewportWidth: width,
      viewportHeight: height,
      controlsSafeLeftPx,
      controlsSafeTopPx,
    });

    expect(framing.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);

    const originProj = projectEnuPointToViewport({
      pointEnu: [0, 0, 0],
      centerEnu: toCenterEnu(
        WEST_HEMPSTEAD_LAT,
        WEST_HEMPSTEAD_LNG,
        framing.centerLat,
        framing.centerLng
      ),
      bearingDeg: framing.bearing,
      pitchDeg: framing.pitch,
      zoom: framing.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });

    expect(originProj.inFront).toBe(true);
    expect(originProj.screenX).toBeGreaterThan(20);
    expect(originProj.screenX).toBeLessThan(width - 20);
    expect(originProj.screenY).toBeGreaterThan(controlsSafeTopPx + 10);
    expect(originProj.screenY).toBeLessThan(height - 20);
  });

  it('C9: preserves side-profile bearing continuity across moonrise/moonset without an abrupt spin', () => {
    const below = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: -0.5,
      azimuthDeg: 110,
      viewportWidth: 1000,
      viewportHeight: 600,
      controlsSafeLeftPx: 0,
      controlsSafeTopPx: 0,
    });
    const above = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: 0.5,
      azimuthDeg: 110,
      viewportWidth: 1000,
      viewportHeight: 600,
      controlsSafeLeftPx: 0,
      controlsSafeTopPx: 0,
    });

    expect(below.bearing).toBeCloseTo((110 + PREFERRED_SIDE_BEARING_OFFSET_DEG) % 360, 5);
    expect(above.bearing).toBeCloseTo(below.bearing, 5);
  });
});

describe('computeCameraAdjustedMoonAppearance', () => {
  it('illuminates the full camera-facing front hemisphere during a full moon even at steep altitude parallax', () => {
    // High full moon at 72° altitude in the South (180°), Sun directly opposite (-72°, 0°)
    const moonAz = 180;
    const moonAlt = 72;
    const moonPosEnu = azimuthAltitudeToEnu(moonAz, moonAlt, 120);
    const sunDirEnu = azimuthAltitudeToEnu(0, -72, 1);

    // Camera pitched at 62° behind observer (large vertical parallax relative to 72° moon ray)
    const { cameraPosEnu } = computeCameraGeometryEnu({
      centerEnu: [0, -30, 0],
      bearingDeg: 180,
      pitchDeg: 62,
      zoom: 17.5,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: 750,
    });

    const appearance = computeCameraAdjustedMoonAppearance({
      moonAzimuthDeg: moonAz,
      moonAltitudeDeg: moonAlt,
      sunDirectionEnu: sunDirEnu,
      cameraPosEnu,
      moonPosEnu,
    });

    const vCamLen = Math.hypot(
      moonPosEnu[0] - cameraPosEnu[0],
      moonPosEnu[1] - cameraPosEnu[1],
      moonPosEnu[2] - cameraPosEnu[2]
    );
    const vCam: Vec3 = [
      (moonPosEnu[0] - cameraPosEnu[0]) / vCamLen,
      (moonPosEnu[1] - cameraPosEnu[1]) / vCamLen,
      (moonPosEnu[2] - cameraPosEnu[2]) / vCamLen,
    ];

    // For a full moon, light rays travel directly along +vCam (from behind camera onto the moon's front face)
    const alignmentWithView =
      appearance.sunLightDirection[0] * vCam[0] +
      appearance.sunLightDirection[1] * vCam[1] +
      appearance.sunLightDirection[2] * vCam[2];

    expect(appearance.illuminationFraction).toBeCloseTo(1, 3);
    expect(alignmentWithView).toBeCloseTo(1, 3);

    // Verify orientation matrix is a proper right-handed rotation (det = +1) with local -X facing camera (-vCam)
    const m = appearance.moonTransformMatrix;
    expect(m).toHaveLength(16);
    // Column 0 is local +X -> should equal +vCam so local -X (u=0.5 near side) points straight at camera
    expect(m[0]).toBeCloseTo(vCam[0], 5);
    expect(m[1]).toBeCloseTo(vCam[1], 5);
    expect(m[2]).toBeCloseTo(vCam[2], 5);
    // Determinant of upper-left 3x3 should be +1 (no mirror flip)
    const det =
      m[0] * (m[5] * m[10] - m[6] * m[9]) -
      m[4] * (m[1] * m[10] - m[2] * m[9]) +
      m[8] * (m[1] * m[6] - m[2] * m[5]);
    expect(det).toBeCloseTo(1, 5);
  });

  it('boosts directional light intensity for thin crescents so the lit limb stays clearly visible', () => {
    // Thin waxing crescent (~6% illuminated): moon at South 30°, Sun 28° to the West of it
    const moonAz = 180;
    const moonAlt = 30;
    const moonPosEnu = azimuthAltitudeToEnu(moonAz, moonAlt, 140);
    const sunDirEnu = azimuthAltitudeToEnu(208, 22, 1);

    const { cameraPosEnu } = computeCameraGeometryEnu({
      centerEnu: [0, -40, 0],
      bearingDeg: 180,
      pitchDeg: 72,
      zoom: 17.5,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: 750,
    });

    const crescent = computeCameraAdjustedMoonAppearance({
      moonAzimuthDeg: moonAz,
      moonAltitudeDeg: moonAlt,
      sunDirectionEnu: sunDirEnu,
      cameraPosEnu,
      moonPosEnu,
    });

    expect(crescent.illuminationFraction).toBeGreaterThan(0.02);
    expect(crescent.illuminationFraction).toBeLessThan(0.15);
    // Thin crescent receives boosted intensity (> 2.5) to counteract Lambertian limb darkening
    expect(crescent.sunLightIntensity).toBeGreaterThan(2.5);
  });
});

describe('shiftLocalDateTime', () => {
  it('steps days forward and backward across month and year boundaries', () => {
    expect(shiftLocalDateTime('2026-12-31', '21:15', { days: 1 })).toEqual({
      date: '2027-01-01',
      time: '21:15',
    });
    expect(shiftLocalDateTime('2026-03-01', '09:00', { days: -1 })).toEqual({
      date: '2026-02-28',
      time: '09:00',
    });
  });

  it('steps hours forward and backward across midnight day boundaries', () => {
    expect(shiftLocalDateTime('2026-11-15', '23:30', { hours: 1 })).toEqual({
      date: '2026-11-16',
      time: '00:30',
    });
    expect(shiftLocalDateTime('2026-11-15', '00:15', { hours: -1 })).toEqual({
      date: '2026-11-14',
      time: '23:15',
    });
  });
});

describe('building-occlusion-free initial spot framing', () => {
  const METERS_PER_DEG_LAT = 111320;
  const EARTH_CIRC = 40075000;

  function makeBoxBuilding(
    xMin: number,
    xMax: number,
    yMin: number,
    yMax: number,
    height: number
  ): BuildingPrismLngLat {
    const mLng = getMetersPerDegLng(WEST_HEMPSTEAD_LAT);
    const corners: [number, number][] = [
      [xMin, yMin],
      [xMax, yMin],
      [xMax, yMax],
      [xMin, yMax],
      [xMin, yMin],
    ];
    return {
      outerRing: corners.map(([x, y]) =>
        localMetersToLngLat(x, y, WEST_HEMPSTEAD_LNG, WEST_HEMPSTEAD_LAT, mLng)
      ),
      minHeight: 0,
      height,
    };
  }

  function toCenterEnu(centerLat: number, centerLng: number): Vec3 {
    const metersPerDegLng = (EARTH_CIRC * Math.cos((WEST_HEMPSTEAD_LAT * Math.PI) / 180)) / 360;
    return [
      (centerLng - WEST_HEMPSTEAD_LNG) * metersPerDegLng,
      (centerLat - WEST_HEMPSTEAD_LAT) * METERS_PER_DEG_LAT,
      0,
    ];
  }

  it('C8 + C1: re-angles around a tall building blocking the primary side-profile camera by mirroring to the opposite side profile while keeping spot and moon clearly visible', () => {
    const width = 1280;
    const height = 800;

    // First compute the unoccluded preferred side-profile camera for a due-South moon (180°, alt 25°)
    const baseline = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: 25,
      azimuthDeg: 180,
      viewportWidth: width,
      viewportHeight: height,
    });
    const baselineCam = computeCameraGeometryEnu({
      centerEnu: toCenterEnu(baseline.centerLat, baseline.centerLng),
      bearingDeg: baseline.bearing,
      pitchDeg: baseline.pitch,
      zoom: baseline.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: height,
    });

    // Place a tall 60m tower directly between the baseline camera and the observer at 25m distance
    const dirLen = Math.hypot(baselineCam.cameraPosEnu[0], baselineCam.cameraPosEnu[1]);
    const ux = baselineCam.cameraPosEnu[0] / dirLen;
    const uy = baselineCam.cameraPosEnu[1] / dirLen;
    const cx = ux * 25;
    const cy = uy * 25;
    const blockingTower = makeBoxBuilding(cx - 18, cx + 18, cy - 18, cy + 18, 60);
    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: [blockingTower],
    });

    // Confirm the unadjusted baseline camera IS occluded by the tower
    expect(isOccluded(baselineCam.cameraPosEnu)).toBe(true);

    // With occlusion avoidance enabled, the solver mirrors to the opposite side profile (-68°),
    // preserving vertical-angle clarity without occlusion!
    const framed = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: 25,
      azimuthDeg: 180,
      viewportWidth: width,
      viewportHeight: height,
      isCameraOccluded: isOccluded,
    });
    const framedCenterEnu = toCenterEnu(framed.centerLat, framed.centerLng);
    const framedCam = computeCameraGeometryEnu({
      centerEnu: framedCenterEnu,
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: height,
    });

    expect(isOccluded(framedCam.cameraPosEnu)).toBe(false);
    expect(framed.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);
    expect(framed.bearing).toBeCloseTo((180 - PREFERRED_SIDE_BEARING_OFFSET_DEG + 360) % 360, 0);

    const originProj = projectEnuPointToViewport({
      pointEnu: [0, 0, 0],
      centerEnu: framedCenterEnu,
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });
    const moonEnu = azimuthAltitudeToEnu(180, 25, framed.visualDistanceMeters);
    const moonProj = projectEnuPointToViewport({
      pointEnu: moonEnu,
      centerEnu: framedCenterEnu,
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });
    const moonRadiusPx = (framed.moonRadiusMeters / moonProj.depthMeters) * framedCam.focalLengthPx;

    expect(originProj.inFront).toBe(true);
    expect(moonProj.inFront).toBe(true);
    expect(originProj.screenX).toBeGreaterThan(20);
    expect(originProj.screenX).toBeLessThan(width - 20);
    expect(originProj.screenY).toBeGreaterThan(20);
    expect(originProj.screenY).toBeLessThan(height - 20);
    expect(moonProj.screenX - moonRadiusPx).toBeGreaterThanOrEqual(10);
    expect(moonProj.screenX + moonRadiusPx).toBeLessThanOrEqual(width - 10);
    expect(moonProj.screenY - moonRadiusPx).toBeGreaterThanOrEqual(10);
    expect(moonProj.screenY + moonRadiusPx).toBeLessThanOrEqual(height - 10);
  });

  it('clears a blocking building on portrait viewports without pushing the moon off the side or going top-down', () => {
    const blockingTower = makeBoxBuilding(-25, 25, 10, 35, 50);
    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: [blockingTower],
    });

    for (const vp of [
      { width: 390, height: 844, hudLeft: 250, hudTop: 310 },
      { width: 500, height: 900, hudLeft: 260, hudTop: 320 },
    ]) {
      const framed = computeMoonFramingCamera({
        observerLat: WEST_HEMPSTEAD_LAT,
        observerLng: WEST_HEMPSTEAD_LNG,
        altitudeDeg: 25,
        azimuthDeg: 180,
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        controlsSafeLeftPx: vp.hudLeft,
        controlsSafeTopPx: vp.hudTop,
        isCameraOccluded: isOccluded,
      });

      const centerEnu = toCenterEnu(framed.centerLat, framed.centerLng);
      const cam = computeCameraGeometryEnu({
        centerEnu,
        bearingDeg: framed.bearing,
        pitchDeg: framed.pitch,
        zoom: framed.zoom,
        lat: WEST_HEMPSTEAD_LAT,
        viewportHeight: vp.height,
      });

      expect(isOccluded(cam.cameraPosEnu)).toBe(false);
      expect(framed.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);

      const moonEnu = azimuthAltitudeToEnu(180, 25, framed.visualDistanceMeters);
      const originProj = projectEnuPointToViewport({
        pointEnu: [0, 0, 0],
        centerEnu,
        bearingDeg: framed.bearing,
        pitchDeg: framed.pitch,
        zoom: framed.zoom,
        lat: WEST_HEMPSTEAD_LAT,
        viewportWidth: vp.width,
        viewportHeight: vp.height,
      });
      const moonProj = projectEnuPointToViewport({
        pointEnu: moonEnu,
        centerEnu,
        bearingDeg: framed.bearing,
        pitchDeg: framed.pitch,
        zoom: framed.zoom,
        lat: WEST_HEMPSTEAD_LAT,
        viewportWidth: vp.width,
        viewportHeight: vp.height,
      });
      const moonRadiusPx = (framed.moonRadiusMeters / moonProj.depthMeters) * cam.focalLengthPx;

      expect(originProj.inFront).toBe(true);
      expect(moonProj.inFront).toBe(true);
      expect(originProj.screenX).toBeGreaterThanOrEqual(16);
      expect(originProj.screenX).toBeLessThanOrEqual(vp.width - 16);
      expect(moonProj.screenX - moonRadiusPx).toBeGreaterThanOrEqual(10);
      expect(moonProj.screenX + moonRadiusPx).toBeLessThanOrEqual(vp.width - 10);
      expect(moonProj.screenY - moonRadiusPx).toBeGreaterThanOrEqual(10);
      expect(moonProj.screenY + moonRadiusPx).toBeLessThanOrEqual(vp.height - 10);
    }
  });

  it('never drops to a top-down view even in an enclosed 4-wall courtyard, while keeping spot and full moon strictly on screen', () => {
    const courtyardBuildings = [
      makeBoxBuilding(-40, 40, 12, 32, 45),   // North wall
      makeBoxBuilding(-40, 40, -32, -12, 45), // South wall
      makeBoxBuilding(12, 32, -40, 40, 45),   // East wall
      makeBoxBuilding(-32, -12, -40, 40, 45), // West wall
    ];
    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: courtyardBuildings,
    });

    const width = 1280;
    const height = 800;
    const framed = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: 40,
      azimuthDeg: 210,
      viewportWidth: width,
      viewportHeight: height,
      isCameraOccluded: isOccluded,
    });

    // Must remain oblique 3D (>= 45°) so the vertical elevation angle stays visible
    expect(framed.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);

    const centerEnu = toCenterEnu(framed.centerLat, framed.centerLng);
    const cam = computeCameraGeometryEnu({
      centerEnu,
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: height,
    });
    const moonEnu = azimuthAltitudeToEnu(210, 40, framed.visualDistanceMeters);
    const originProj = projectEnuPointToViewport({
      pointEnu: [0, 0, 0],
      centerEnu,
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });
    const moonProj = projectEnuPointToViewport({
      pointEnu: moonEnu,
      centerEnu,
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: width,
      viewportHeight: height,
    });
    const moonRadiusPx = (framed.moonRadiusMeters / moonProj.depthMeters) * cam.focalLengthPx;

    expect(originProj.inFront).toBe(true);
    expect(moonProj.inFront).toBe(true);
    expect(moonProj.screenX - moonRadiusPx).toBeGreaterThanOrEqual(10);
    expect(moonProj.screenX + moonRadiusPx).toBeLessThanOrEqual(width - 10);
    expect(moonProj.screenY - moonRadiusPx).toBeGreaterThanOrEqual(10);
    expect(moonProj.screenY + moonRadiusPx).toBeLessThanOrEqual(height - 10);
  });

  it('clears a moderate 4-wall courtyard by pitching steeper within oblique 3D bounds (>= 45°) without going top-down', () => {
    const moderateCourtyard = [
      makeBoxBuilding(-45, 45, 22, 34, 20),   // North wall
      makeBoxBuilding(-45, 45, -34, -22, 20), // South wall
      makeBoxBuilding(22, 34, -45, 45, 20),   // East wall
      makeBoxBuilding(-34, -22, -45, 45, 20), // West wall
    ];
    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: moderateCourtyard,
    });

    const framed = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: 30,
      azimuthDeg: 180,
      viewportWidth: 1280,
      viewportHeight: 800,
      isCameraOccluded: isOccluded,
    });

    const cam = computeCameraGeometryEnu({
      centerEnu: toCenterEnu(framed.centerLat, framed.centerLng),
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: 800,
    });

    expect(isOccluded(cam.cameraPosEnu)).toBe(false);
    expect(framed.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);
  });

  it('C8 + C9: also clears building occlusion when the moon is below the horizon while keeping oblique 3D pitch', () => {
    const baseline = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: -10,
      azimuthDeg: 180,
      viewportWidth: 1280,
      viewportHeight: 800,
    });
    const baselineCam = computeCameraGeometryEnu({
      centerEnu: toCenterEnu(baseline.centerLat, baseline.centerLng),
      bearingDeg: baseline.bearing,
      pitchDeg: baseline.pitch,
      zoom: baseline.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: 800,
    });
    const dirLen = Math.hypot(baselineCam.cameraPosEnu[0], baselineCam.cameraPosEnu[1]);
    const cx = (baselineCam.cameraPosEnu[0] / dirLen) * 25;
    const cy = (baselineCam.cameraPosEnu[1] / dirLen) * 25;
    const blockingTower = makeBoxBuilding(cx - 18, cx + 18, cy - 18, cy + 18, 60);
    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: [blockingTower],
    });

    expect(isOccluded(baselineCam.cameraPosEnu)).toBe(true);

    const framed = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: -10,
      azimuthDeg: 180,
      viewportWidth: 1280,
      viewportHeight: 800,
      isCameraOccluded: isOccluded,
    });

    const framedCam = computeCameraGeometryEnu({
      centerEnu: toCenterEnu(framed.centerLat, framed.centerLng),
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: 800,
    });

    expect(isOccluded(framedCam.cameraPosEnu)).toBe(false);
    expect(framed.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);
  });

  it('steps outward to secondary side-profile angles (±55°/±80°) rather than head-on when both ±68° cameras are occluded', () => {
    const width = 1280;
    const height = 800;
    const az = 180;
    const alt = 30;

    // Place towers along both +68° and -68° camera lines of sight
    const towers: BuildingPrismLngLat[] = [];
    for (const offset of [PREFERRED_SIDE_BEARING_OFFSET_DEG, -PREFERRED_SIDE_BEARING_OFFSET_DEG]) {
      const b = (az + offset + 360) % 360;
      const cam = computeCameraGeometryEnu({
        centerEnu: [0, 0, 0],
        bearingDeg: b,
        pitchDeg: 72,
        zoom: 17.5,
        lat: WEST_HEMPSTEAD_LAT,
        viewportHeight: height,
      });
      const len = Math.hypot(cam.cameraPosEnu[0], cam.cameraPosEnu[1]);
      const cx = (cam.cameraPosEnu[0] / len) * 28;
      const cy = (cam.cameraPosEnu[1] / len) * 28;
      towers.push(makeBoxBuilding(cx - 10, cx + 10, cy - 10, cy + 10, 65));
    }

    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: towers,
    });

    const framed = computeMoonFramingCamera({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      altitudeDeg: alt,
      azimuthDeg: az,
      viewportWidth: width,
      viewportHeight: height,
      isCameraOccluded: isOccluded,
    });

    const cam = computeCameraGeometryEnu({
      centerEnu: toCenterEnu(framed.centerLat, framed.centerLng),
      bearingDeg: framed.bearing,
      pitchDeg: framed.pitch,
      zoom: framed.zoom,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: height,
    });
    const offAz = Math.abs((((framed.bearing - az) % 360) + 540) % 360 - 180);

    expect(isOccluded(cam.cameraPosEnu)).toBe(false);
    expect(framed.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);
    // Should step to a clear side-profile bearing (not collapse to head-on 0°)
    expect(offAz).toBeGreaterThanOrEqual(MIN_SIDE_PROFILE_OFFSET_DEG);
  });
});

describe('additional lunar utility, projection, framing, and coordinate corner cases', () => {
  it('formatLunarStatusText returns accurate labels for all visibility states', () => {
    expect(
      formatLunarStatusText({ isBelowHorizon: true, isObstructed: true, unobstructedCellCount: 5 })
    ).toBe('Moon is below horizon');
    expect(
      formatLunarStatusText({ isBelowHorizon: false, isObstructed: false, unobstructedCellCount: 0 })
    ).toBe('Moon is above horizon (clear view)');
    expect(
      formatLunarStatusText({ isBelowHorizon: false, isObstructed: true, unobstructedCellCount: 12 })
    ).toBe('Blocked by building — clear area highlighted');
    expect(
      formatLunarStatusText({ isBelowHorizon: false, isObstructed: true, unobstructedCellCount: 0 })
    ).toBe('Blocked by building (no nearby clear area)');
  });

  it('resolveDateInput handles Date, ISO strings, epoch ms (including 0), and invalid/missing values', () => {
    const fixed = new Date('2026-11-15T22:00:00Z');
    expect(resolveDateInput(fixed)).toBe(fixed);
    expect(resolveDateInput('2026-11-15T22:00:00Z').getTime()).toBe(fixed.getTime());
    expect(resolveDateInput(0).getTime()).toBe(0);
    expect(resolveDateInput(fixed.getTime()).getTime()).toBe(fixed.getTime());

    const before = Date.now();
    const fallbackNull = resolveDateInput(null);
    const fallbackInvalidDate = resolveDateInput(new Date('invalid'));
    const fallbackBadStr = resolveDateInput('   ');
    const fallbackNan = resolveDateInput(Number.NaN);
    const fallbackInf = resolveDateInput(Number.POSITIVE_INFINITY);
    const after = Date.now();

    for (const d of [fallbackNull, fallbackInvalidDate, fallbackBadStr, fallbackNan, fallbackInf]) {
      expect(d.getTime()).toBeGreaterThanOrEqual(before - 5);
      expect(d.getTime()).toBeLessThanOrEqual(after + 5);
    }
  });

  it('computeIlluminationPct spans 0% (eclipse/new), ~50% (quarter), and 100% (full) accurately', () => {
    const eclipseState = calculateMoonAndSunState({
      date: new Date('2024-04-08T18:42:00Z'),
      lat: 32.7767,
      lng: -96.797,
      zoom: 14,
    });
    expect(computeIlluminationPct(eclipseState)).toBe(0);

    // Synthetic exact full moon (sun opposite moon: light travels along moon ray)
    const [mE, mN, mU] = azimuthAltitudeToEnu(180, 45, 1);
    const fullPct = computeIlluminationPct({
      ...eclipseState,
      azimuthDeg: 180,
      altitudeDeg: 45,
      sunLightDirection: [mE, mN, mU],
    });
    expect(fullPct).toBe(100);

    // Synthetic exact quarter moon (sun perpendicular to moon)
    const [qE, qN, qU] = azimuthAltitudeToEnu(90, 0, 1);
    const quarterPct = computeIlluminationPct({
      ...eclipseState,
      azimuthDeg: 180,
      altitudeDeg: 0,
      sunLightDirection: [-qE, -qN, -qU],
    });
    expect(quarterPct).toBe(50);
  });

  it('handles local date/time edge cases including leap days, seconds, combined deltas, and fallbackNow', () => {
    expect(formatLocalDate(new Date(2026, 0, 5, 0, 7))).toBe('2026-01-05');
    expect(formatLocalTime(new Date(2026, 0, 5, 0, 7))).toBe('00:07');

    // Accepts HH:MM:SS time strings and rejects incomplete/NaN parts
    const withSeconds = parseLocalDateTime('2024-02-29', '09:30:45');
    expect(withSeconds).not.toBeNull();
    expect(withSeconds!.getDate()).toBe(29);
    expect(parseLocalDateTime('2026-11', '09:00')).toBeNull();
    expect(parseLocalDateTime('2026-11-15', '09')).toBeNull();
    expect(parseLocalDateTime('2026-ab-15', '09:00')).toBeNull();

    // Leap year rollover + combined days & hours + fallbackNow
    expect(shiftLocalDateTime('2024-02-28', '23:30', { days: 1, hours: 1 })).toEqual({
      date: '2024-03-01',
      time: '00:30',
    });
    expect(shiftLocalDateTime('2024-03-01', '12:00', { days: -1 })).toEqual({
      date: '2024-02-29',
      time: '12:00',
    });
    expect(shiftLocalDateTime('2026-06-10', '14:20', {})).toEqual({
      date: '2026-06-10',
      time: '14:20',
    });
    const fallback = new Date(2026, 5, 1, 10, 0);
    expect(shiftLocalDateTime('bad-date', 'bad-time', { hours: 2 }, fallback)).toEqual({
      date: '2026-06-01',
      time: '12:00',
    });
  });

  it('parseCoordinatesFromText handles en-dashes, boundaries, leading decimals, cardinals, word boundaries, and invalid URLs', () => {
    // En-dash & explicit plus signs & leading decimals
    expect(parseCoordinatesFromText('40.7128, –74.0060')).toEqual({
      latitude: 40.7128,
      longitude: -74.006,
    });
    expect(parseCoordinatesFromText('+37.42, +122.08')).toEqual({
      latitude: 37.42,
      longitude: 122.08,
    });
    expect(parseCoordinatesFromText('.5, -.25')).toEqual({
      latitude: 0.5,
      longitude: -0.25,
    });

    // Exact globe boundaries are valid; just past boundaries are rejected
    expect(parseCoordinatesFromText('90, 180')).toEqual({ latitude: 90, longitude: 180 });
    expect(parseCoordinatesFromText('-90, -180')).toEqual({ latitude: -90, longitude: -180 });
    expect(parseCoordinatesFromText('0, 0')).toEqual({ latitude: 0, longitude: 0 });
    expect(parseCoordinatesFromText('90.0001, 0')).toBeNull();
    expect(parseCoordinatesFromText('0, 180.0001')).toBeNull();

    // Lowercase cardinals & cardinal sign overrides & word-boundary safety ("near" shouldn't match N)
    expect(parseCoordinatesFromText('37.42n, 122.08w')).toEqual({
      latitude: 37.42,
      longitude: -122.08,
    });
    expect(parseCoordinatesFromText('-33.86° S, -151.20° E')).toEqual({
      latitude: -33.86,
      longitude: 151.2,
    });
    expect(parseCoordinatesFromText('40.7near -73.9west')).toEqual({
      latitude: 40.7,
      longitude: -73.9,
    });

    // Mixed decimal + integer and skipping leading out-of-range numbers
    expect(parseCoordinatesFromText('37.42, -122')).toEqual({ latitude: 37.42, longitude: -122 });
    expect(parseCoordinatesFromText('Year 2026 code 120.5 coords 37.42 -122.08')).toEqual({
      latitude: 37.42,
      longitude: -122.08,
    });

    // Invalid @lat,lng falls through to valid query params; Apple Maps ?ll= works
    expect(
      parseCoordinatesFromText('https://example.com/@99.0,250.0?ll=35.6895,139.6917')
    ).toEqual({
      latitude: 35.6895,
      longitude: 139.6917,
    });

    // Whitespace / non-string guard
    expect(parseCoordinatesFromText('   ')).toBeNull();
    expect(parseCoordinatesFromText(null as unknown as string)).toBeNull();
  });

  it('getMetersPerPixel scales by cos(lat) and zoom and clamps safely at the poles', () => {
    const eqZ0 = getMetersPerPixel(0, 0);
    expect(eqZ0).toBeCloseTo(40075000 / 512, 2);
    expect(getMetersPerPixel(0, 1)).toBeCloseTo(eqZ0 / 2, 4);
    expect(getMetersPerPixel(60, 10)).toBeCloseTo(getMetersPerPixel(0, 10) * 0.5, 4);

    // At the exact poles (cos(90°) = 0), cosLat clamps to 0.05 so mpp stays strictly positive
    const poleMpp = getMetersPerPixel(90, 15);
    expect(poleMpp).toBeGreaterThan(0);
    expect(poleMpp).toBeCloseTo(getMetersPerPixel(0, 15) * 0.05, 5);
  });

  it('computeCameraGeometryEnu and projectEnuPointToViewport produce an orthonormal camera frame and accurate projections', () => {
    const geom = computeCameraGeometryEnu({
      centerEnu: [10, -20, 0],
      bearingDeg: 135,
      pitchDeg: 60,
      zoom: 17,
      lat: WEST_HEMPSTEAD_LAT,
      viewportHeight: 100, // clamped to 200
    });

    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
    expect(len(geom.rightDir)).toBeCloseTo(1, 6);
    expect(len(geom.upDir)).toBeCloseTo(1, 6);
    expect(len(geom.lookDir)).toBeCloseTo(1, 6);
    expect(dot(geom.rightDir, geom.upDir)).toBeCloseTo(0, 6);
    expect(dot(geom.rightDir, geom.lookDir)).toBeCloseTo(0, 6);
    expect(dot(geom.upDir, geom.lookDir)).toBeCloseTo(0, 6);
    expect(
      Math.hypot(
        10 - geom.cameraPosEnu[0],
        -20 - geom.cameraPosEnu[1],
        0 - geom.cameraPosEnu[2]
      )
    ).toBeCloseTo(geom.cameraToCenterMeters, 4);

    // Center point projects to exact viewport center (ndc = 0, 0)
    const centerProj = projectEnuPointToViewport({
      pointEnu: [10, -20, 0],
      centerEnu: [10, -20, 0],
      bearingDeg: 0,
      pitchDeg: 60,
      zoom: 17,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    expect(centerProj.inFront).toBe(true);
    expect(centerProj.screenX).toBeCloseTo(400, 5);
    expect(centerProj.screenY).toBeCloseTo(300, 5);
    expect(centerProj.ndcX).toBeCloseTo(0, 5);
    expect(centerProj.ndcY).toBeCloseTo(0, 5);

    // Point behind the camera returns inFront: false and NaN screen coords
    const behindProj = projectEnuPointToViewport({
      pointEnu: [0, -10000, 10000],
      centerEnu: [0, 0, 0],
      bearingDeg: 0,
      pitchDeg: 60,
      zoom: 17,
      lat: WEST_HEMPSTEAD_LAT,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    expect(behindProj.inFront).toBe(false);
    expect(Number.isNaN(behindProj.screenX)).toBe(true);
    expect(Number.isNaN(behindProj.screenY)).toBe(true);
  });

  it('computeSafeViewportRegion covers landscape, portrait, cramped-HUD fallback, and minimum dimension clamping', () => {
    // Landscape: uses open space to the right of HUD
    const land = computeSafeViewportRegion({
      viewportWidth: 1200,
      viewportHeight: 700,
      controlsSafeLeftPx: 280,
      controlsSafeTopPx: 310,
    });
    expect(land.hudAvoidanceActive).toBe(true);
    expect(land.minX).toBe(292);
    expect(land.centerX).toBe(600); // roomy landscape keeps true horizontal center

    // Compact landscape: right band fits >=260px, centerX shifts right of viewport center
    const compactLand = computeSafeViewportRegion({
      viewportWidth: 640,
      viewportHeight: 500,
      controlsSafeLeftPx: 280,
      controlsSafeTopPx: 310,
    });
    expect(compactLand.hudAvoidanceActive).toBe(true);
    expect(compactLand.centerX).toBeGreaterThan(320);

    // Portrait: uses full-width band below HUD
    const port = computeSafeViewportRegion({
      viewportWidth: 390,
      viewportHeight: 800,
      controlsSafeLeftPx: 250,
      controlsSafeTopPx: 310,
    });
    expect(port.hudAvoidanceActive).toBe(true);
    expect(port.minY).toBe(322);
    expect(port.centerX).toBe(195);

    // Cramped tiny viewport where neither right nor below fits -> disables HUD avoidance cleanly
    const cramped = computeSafeViewportRegion({
      viewportWidth: 180, // clamped to 240
      viewportHeight: 200, // clamped to 240
      controlsSafeLeftPx: 220,
      controlsSafeTopPx: 200,
    });
    expect(cramped.hudAvoidanceActive).toBe(false);
    expect(cramped.usableWidth).toBe(240 - 32);
    expect(cramped.usableHeight).toBe(240 - 32);
  });

  it('computeClearMoonRadiusMeters and computeEffectiveMoonDistanceMeters handle invalid/boundary inputs safely', () => {
    expect(
      computeClearMoonRadiusMeters({
        depthMeters: 0,
        viewportWidth: 800,
        viewportHeight: 600,
        baseMoonRadiusMeters: 6,
      })
    ).toBe(6);
    expect(
      computeClearMoonRadiusMeters({
        depthMeters: Number.NaN,
        viewportWidth: 800,
        viewportHeight: 600,
        baseMoonRadiusMeters: 6,
      })
    ).toBe(6);

    const nearR = computeClearMoonRadiusMeters({
      depthMeters: 150,
      viewportWidth: 1000,
      viewportHeight: 700,
      baseMoonRadiusMeters: 6,
    });
    const farR = computeClearMoonRadiusMeters({
      depthMeters: 300,
      viewportWidth: 1000,
      viewportHeight: 700,
      baseMoonRadiusMeters: 6,
    });
    expect(farR).toBeGreaterThan(nearR);

    // Below horizon returns exact base distance from computeScaleForZoom
    expect(
      computeEffectiveMoonDistanceMeters({
        lat: WEST_HEMPSTEAD_LAT,
        zoom: 17.5,
        altitudeDeg: -5,
        viewportHeight: 600,
      })
    ).toBe(computeScaleForZoom(17.5).visualDistanceMeters);

    // Exact zenith stays finite and >= 15m
    const zenithDist = computeEffectiveMoonDistanceMeters({
      lat: WEST_HEMPSTEAD_LAT,
      zoom: 17.5,
      altitudeDeg: 90,
      azimuthDeg: 180,
      bearingDeg: 248,
      viewportWidth: 400,
      viewportHeight: 400,
      pitchDeg: 60,
    });
    expect(Number.isFinite(zenithDist)).toBe(true);
    expect(zenithDist).toBeGreaterThanOrEqual(15);
  });

  it('computeMoonFramingCamera handles Southern Hemisphere, high latitude, zenith, horizon=0, wrapped azimuths, and tiny viewports', () => {
    const locations = [
      { lat: -33.8688, lng: 151.2093 }, // Sydney
      { lat: 64.1466, lng: -21.9426 },  // Reykjavik
      { lat: 0, lng: 179.99 },          // Equator / Antimeridian
    ];

    for (const loc of locations) {
      for (const alt of [0, 0.2, 45, 90]) {
        for (const az of [-45, 405]) {
          const framing = computeMoonFramingCamera({
            observerLat: loc.lat,
            observerLng: loc.lng,
            altitudeDeg: alt,
            azimuthDeg: az,
            viewportWidth: 240,
            viewportHeight: 240,
            controlsSafeLeftPx: 0,
            controlsSafeTopPx: 0,
          });
          expect(Number.isFinite(framing.centerLat)).toBe(true);
          expect(Number.isFinite(framing.centerLng)).toBe(true);
          expect(framing.bearing).toBeGreaterThanOrEqual(0);
          expect(framing.bearing).toBeLessThan(360);
          expect(framing.pitch).toBeGreaterThanOrEqual(MIN_3D_PITCH_DEG);
          expect(framing.visualDistanceMeters).toBeGreaterThan(0);
          expect(framing.moonRadiusMeters).toBeGreaterThan(0);
        }
      }
    }
  });

  it('computeCameraAdjustedMoonAppearance handles new moon, quarter moon, exact zenith, and degenerate vectors', () => {
    const moonPosEnu = azimuthAltitudeToEnu(180, 90, 120);
    // Exact zenith moon (tests fallbackAzimuthDeg in buildSkyAlignedBasis) + new moon (sun aligned with moon)
    const zenithNew = computeCameraAdjustedMoonAppearance({
      moonAzimuthDeg: 180,
      moonAltitudeDeg: 90,
      sunDirectionEnu: [0, 0, 1],
      cameraPosEnu: [0, -100, 120],
      moonPosEnu,
    });
    expect(zenithNew.illuminationFraction).toBeCloseTo(0, 3);
    expect(zenithNew.sunLightIntensity).toBe(4.2);
    expect(zenithNew.moonTransformMatrix.every(Number.isFinite)).toBe(true);

    // Quarter moon (sun 90° from moon)
    const quarter = computeCameraAdjustedMoonAppearance({
      moonAzimuthDeg: 180,
      moonAltitudeDeg: 30,
      sunDirectionEnu: azimuthAltitudeToEnu(90, 0, 1),
      cameraPosEnu: [50, -50, 100],
      moonPosEnu: azimuthAltitudeToEnu(180, 30, 120),
    });
    expect(quarter.illuminationFraction).toBeCloseTo(0.5, 2);

    // Degenerate zero-length vectors stay finite
    const degen = computeCameraAdjustedMoonAppearance({
      moonAzimuthDeg: 0,
      moonAltitudeDeg: 45,
      sunDirectionEnu: [0, 0, 0],
      cameraPosEnu: [10, 10, 10],
      moonPosEnu: [10, 10, 10],
    });
    expect(degen.sunLightDirection.every(Number.isFinite)).toBe(true);
    expect(degen.moonTransformMatrix.every(Number.isFinite)).toBe(true);
  });
});

