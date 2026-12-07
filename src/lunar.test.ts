import { describe, expect, it } from 'vitest';
import * as SunCalc from 'suncalc';
import {
  azimuthAltitudeToEnu,
  calculateMoonAndSunState,
  computeCameraAdjustedMoonAppearance,
  computeCameraGeometryEnu,
  computeEffectiveMoonDistanceMeters,
  computeMoonFramingCamera,
  computeSafeViewportRegion,
  computeScaleForZoom,
  formatLocalDate,
  formatLocalTime,
  MIN_3D_PITCH_DEG,
  parseLocalDateTime,
  projectEnuPointToViewport,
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

  it('centers the framed sightline below the HUD on portrait screens instead of pushing it off the right side', () => {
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

    // Horizontally centered near 195px (never shoved right of 250px) and cleanly below the 310px HUD
    expect(Math.abs(moonProj.screenX - width * 0.5)).toBeLessThan(20);
    expect(moonProj.screenY).toBeGreaterThan(controlsSafeTopPx + 20);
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

  it('re-angles the camera around a tall building behind the initial spot while keeping both spot and moon clearly visible', () => {
    // Moon is due South (180°, alt 25°), so default camera sits due North of the initial spot.
    // Place a tall 50m tower 12m North of the initial spot, directly blocking the default camera sightline!
    const blockingTower = makeBoxBuilding(-25, 25, 10, 35, 50);
    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: [blockingTower],
    });

    const width = 1280;
    const height = 800;

    // Confirm the unadjusted baseline camera IS occluded by the tower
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
    expect(isOccluded(baselineCam.cameraPosEnu)).toBe(true);

    // With occlusion avoidance enabled, the chosen camera is NOT occluded AND keeps spot + moon in view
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

  it('also clears building occlusion when the moon is below the horizon while keeping oblique 3D pitch', () => {
    const blockingTower = makeBoxBuilding(-25, 25, 10, 35, 50);
    const isOccluded = createCameraOcclusionChecker({
      observerLat: WEST_HEMPSTEAD_LAT,
      observerLng: WEST_HEMPSTEAD_LNG,
      buildings: [blockingTower],
    });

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
});


