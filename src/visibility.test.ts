import { describe, expect, it } from 'vitest';
import {
  analyzeMoonVisibility,
  BuildingPrismLngLat,
  computeLocalObstaclesSignature,
  findClosestBuilding,
  getMetersPerDegLng,
  getStreetHalfWidthMeters,
  intersectRayWithBuildingPrism,
  isPointInRings2D,
  lngLatToLocalMeters,
  localMetersToLngLat,
  LocalBuildingPrism,
  outsetRing2D,
  StreetCorridorLngLat,
} from './visibility';

const OBS_LAT = 40.70;
const OBS_LNG = -73.65;

function metersBoxToLngLat(
  xMin: number,
  yMin: number,
  xMax: number,
  yMax: number
): [number, number][] {
  const mPerLng = getMetersPerDegLng(OBS_LAT);
  return [
    localMetersToLngLat(xMin, yMin, OBS_LNG, OBS_LAT, mPerLng),
    localMetersToLngLat(xMax, yMin, OBS_LNG, OBS_LAT, mPerLng),
    localMetersToLngLat(xMax, yMax, OBS_LNG, OBS_LAT, mPerLng),
    localMetersToLngLat(xMin, yMax, OBS_LNG, OBS_LAT, mPerLng),
    localMetersToLngLat(xMin, yMin, OBS_LNG, OBS_LAT, mPerLng),
  ];
}

function makeLocalBox(
  xMin: number,
  yMin: number,
  xMax: number,
  yMax: number,
  minHeight = 0,
  height = 20
): LocalBuildingPrism {
  return {
    outerRing: [
      [xMin, yMin],
      [xMax, yMin],
      [xMax, yMax],
      [xMin, yMax],
    ],
    holes: [],
    minHeight,
    height,
    xMin,
    xMax,
    yMin,
    yMax,
  };
}

describe('intersectRayWithBuildingPrism', () => {
  it('detects exact hit distance when ray intersects a building wall', () => {
    const building = makeLocalBox(30, -10, 50, 10, 0, 25);
    const tan20 = Math.tan((20 * Math.PI) / 180); // ~0.364 -> z=10.9m at x=30m

    const hit = intersectRayWithBuildingPrism(0, 0, 0, 1, 0, tan20, building);
    expect(hit).not.toBeNull();
    expect(hit!).toBeCloseTo(30, 5);
  });

  it('returns null when ray clears over the roof of the building', () => {
    const building = makeLocalBox(30, -10, 50, 10, 0, 10);
    const tan30 = Math.tan((30 * Math.PI) / 180); // ~0.577 -> z=17.3m at x=30m (>10m)

    const hit = intersectRayWithBuildingPrism(0, 0, 0, 1, 0, tan30, building);
    expect(hit).toBeNull();
  });

  it('returns null when ray passes underneath an elevated skybridge (minHeight > zExit)', () => {
    const skybridge = makeLocalBox(30, -10, 40, 10, 20, 30);
    const tan10 = Math.tan((10 * Math.PI) / 180); // ~0.176 -> zExit=7.05m at x=40m (<20m)

    const hit = intersectRayWithBuildingPrism(0, 0, 0, 1, 0, tan10, skybridge);
    expect(hit).toBeNull();
  });

  it('handles courtyard holes so observer inside a courtyard only hits the far wall', () => {
    const donut: LocalBuildingPrism = {
      outerRing: [
        [-40, -40],
        [40, -40],
        [40, 40],
        [-40, 40],
      ],
      holes: [
        [
          [-20, -20],
          [20, -20],
          [20, 20],
          [-20, 20],
        ],
      ],
      minHeight: 0,
      height: 30,
      xMin: -40,
      xMax: 40,
      yMin: -40,
      yMax: 40,
    };

    const tan20 = Math.tan((20 * Math.PI) / 180); // at x=20, z=7.28m (<30m)
    const hit = intersectRayWithBuildingPrism(0, 0, 0, 1, 0, tan20, donut);
    expect(hit).not.toBeNull();
    expect(hit!).toBeCloseTo(20, 5);
  });
});

describe('analyzeMoonVisibility', () => {
  it('returns unobstructed and no highlights when moon is below horizon', () => {
    const building: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(10, -10, 30, 10),
      minHeight: 0,
      height: 30,
    };

    const result = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: -5,
      moonAzimuthDeg: 90,
      buildings: [building],
      streets: [],
    });

    expect(result.isMoonAboveHorizon).toBe(false);
    expect(result.isObserverObstructed).toBe(false);
    expect(result.highlightFeatures).toHaveLength(0);
  });

  it('does not highlight any area when the observer already has a clear view', () => {
    // Building is to the West (-x), while moon is due East (az = 90)
    const buildingWest: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-40, -10, -20, 10),
      minHeight: 0,
      height: 30,
    };

    const result = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 90,
      buildings: [buildingWest],
      streets: [],
    });

    expect(result.isMoonAboveHorizon).toBe(true);
    expect(result.isObserverObstructed).toBe(false);
    expect(result.firstHitDistanceMeters).toBeNull();
    expect(result.highlightFeatures).toHaveLength(0);
  });

  it('highlights nearby clear areas when blocked by a building and excludes buildings and streets', () => {
    const mPerLng = getMetersPerDegLng(OBS_LAT);

    // Building directly East of observer (x in [20, 40], y in [-15, 15], height 30m)
    const blockingBuilding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(20, -15, 40, 15),
      minHeight: 0,
      height: 30,
    };

    // Street running North-South along x = -12m (minor street halfWidth = 6.5m)
    const nsStreet: StreetCorridorLngLat = {
      lines: [
        [
          localMetersToLngLat(-12, -100, OBS_LNG, OBS_LAT, mPerLng),
          localMetersToLngLat(-12, 100, OBS_LNG, OBS_LAT, mPerLng),
        ],
      ],
      halfWidthMeters: getStreetHalfWidthMeters('minor')!,
    };

    const result = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 90, // East (+x)
      buildings: [blockingBuilding],
      streets: [nsStreet],
      searchRadiusMeters: 60,
      cellSizeMeters: 4,
    });

    expect(result.isMoonAboveHorizon).toBe(true);
    expect(result.isObserverObstructed).toBe(true);
    expect(result.firstHitDistanceMeters).toBeCloseTo(20, 3);
    expect(result.highlightFeatures.length).toBeGreaterThan(0);
    expect(result.unobstructedCellCount).toBeGreaterThan(0);

    const isPointHighlighted = (x: number, y: number) =>
      result.highlightFeatures.some((f) => {
        const localRings = f.geometry.coordinates.map((ring) =>
          ring.map(([lng, lat]) => lngLatToLocalMeters(lng, lat, OBS_LNG, OBS_LAT, mPerLng))
        );
        return isPointInRings2D(x, y, localRings);
      });

    // Building interior must NOT be highlighted
    expect(isPointHighlighted(30, 0)).toBe(false);
    // Building shadow behind building must NOT be highlighted
    expect(isPointHighlighted(0, 0)).toBe(false);
    expect(isPointHighlighted(-20, 0)).toBe(false);
    // Street corridor along x = -12 (halfWidth = 3.5m) must NOT be highlighted
    expect(isPointHighlighted(-12, 30)).toBe(false);
    expect(isPointHighlighted(-14, 30)).toBe(false);
    expect(isPointHighlighted(-10, 30)).toBe(false);

    // Verify a spot due North at (0, 30) IS highlighted (outside building shadow y in [-15, 15])
    expect(isPointHighlighted(0, 30)).toBe(true);
    // Verify spot West of the street at (-20, 30) IS highlighted
    expect(isPointHighlighted(-20, 30)).toBe(true);
  });

  it('produces smooth straight edges along diagonal streets rather than jagged grid steps', () => {
    const mPerLng = getMetersPerDegLng(OBS_LAT);

    // Blocking building East of observer
    const blockingBuilding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(20, -10, 35, 10),
      minHeight: 0,
      height: 25,
    };

    // Diagonal street at ~36.87 deg (direction 4, 3) passing through (0, 30)
    const dirX = 0.8;
    const dirY = 0.6;
    const normX = -dirY;
    const normY = dirX;
    const halfWidth = 3.5;

    const diagStreet: StreetCorridorLngLat = {
      lines: [
        [
          localMetersToLngLat(-80 * dirX, 30 - 80 * dirY, OBS_LNG, OBS_LAT, mPerLng),
          localMetersToLngLat(80 * dirX, 30 + 80 * dirY, OBS_LNG, OBS_LAT, mPerLng),
        ],
      ],
      halfWidthMeters: halfWidth,
    };

    const result = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 90,
      buildings: [blockingBuilding],
      streets: [diagStreet],
      searchRadiusMeters: 60,
    });

    expect(result.isObserverObstructed).toBe(true);
    expect(result.highlightFeatures.length).toBeGreaterThan(0);

    // Find long straight polygon edges running strictly parallel to the diagonal street at +/-halfWidth
    let longParallelStreetEdges = 0;
    for (const f of result.highlightFeatures) {
      for (const ring of f.geometry.coordinates) {
        const localRing = ring.map(([lng, lat]) =>
          lngLatToLocalMeters(lng, lat, OBS_LNG, OBS_LAT, mPerLng)
        );
        for (let i = 1; i < localRing.length; i++) {
          const [ax, ay] = localRing[i - 1];
          const [bx, by] = localRing[i];
          const segLen = Math.hypot(bx - ax, by - ay);
          if (segLen < 20) continue;
          const ux = (bx - ax) / segLen;
          const uy = (by - ay) / segLen;
          const parallelDot = Math.abs(ux * dirX + uy * dirY);
          const midX = (ax + bx) / 2;
          const midY = (ay + by) / 2;
          const perpDist = Math.abs((midX - 0) * normX + (midY - 30) * normY);
          if (parallelDot > 0.999 && Math.abs(perpDist - halfWidth) < 0.2) {
            longParallelStreetEdges++;
          }
        }
      }
    }

    // Both sides of the diagonal street should have smooth, continuous straight edges (>= 20m long)
    expect(longParallelStreetEdges).toBeGreaterThanOrEqual(2);
  });

  it('includes sidewalks between the street curb and building wall as clear areas', () => {
    const mPerLng = getMetersPerDegLng(OBS_LAT);

    // N-S minor street along x = 0 (curb at x = +/-3.5m)
    const minorStreet: StreetCorridorLngLat = {
      lines: [
        [
          localMetersToLngLat(0, -100, OBS_LNG, OBS_LAT, mPerLng),
          localMetersToLngLat(0, 100, OBS_LNG, OBS_LAT, mPerLng),
        ],
      ],
      halfWidthMeters: getStreetHalfWidthMeters('minor')!,
    };

    // Building East of the sidewalk: x in [6, 26], y in [-10, 10]
    // Sidewalk strip sits at x in (3.5, 6.0) right between curb and building wall
    const building: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(6, -10, 26, 10),
      minHeight: 0,
      height: 30,
    };

    // Observer standing at (0, 0) blocked by building to the East (az = 90)
    const result = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 90,
      buildings: [building],
      streets: [minorStreet],
      searchRadiusMeters: 60,
      cellSizeMeters: 2.5,
    });

    expect(result.isObserverObstructed).toBe(true);

    // Sidewalk at x = 5m, y = 20m (clear of building shadow y in [-10, 10]) MUST be highlighted
    const sidewalkClear = result.highlightFeatures.some((f) => {
      const localRings = f.geometry.coordinates.map((ring) =>
        ring.map(([lng, lat]) => lngLatToLocalMeters(lng, lat, OBS_LNG, OBS_LAT, mPerLng))
      );
      return isPointInRings2D(5, 20, localRings);
    });
    expect(sidewalkClear).toBe(true);

    // Roadway at x = 0m, y = 20m MUST NOT be highlighted
    const roadwayClear = result.highlightFeatures.some((f) => {
      const localRings = f.geometry.coordinates.map((ring) =>
        ring.map(([lng, lat]) => lngLatToLocalMeters(lng, lat, OBS_LNG, OBS_LAT, mPerLng))
      );
      return isPointInRings2D(0, 20, localRings);
    });
    expect(roadwayClear).toBe(false);
  });
});

describe('getStreetHalfWidthMeters', () => {
  it('returns curb half-widths for vehicular/rail streets and null for pedestrian paths/sidewalks', () => {
    expect(getStreetHalfWidthMeters('motorway')).toBe(9);
    expect(getStreetHalfWidthMeters('primary')).toBe(6);
    expect(getStreetHalfWidthMeters('minor')).toBe(3.5);
    expect(getStreetHalfWidthMeters('service')).toBe(2.5);
    expect(getStreetHalfWidthMeters('path')).toBeNull();
  });
});

describe('findClosestBuilding', () => {
  it('selects the building whose wall is closest to the center dot and preserves its height metadata', () => {
    const farSmall: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(25, -5, 35, 5),
      minHeight: 0,
      height: 12,
    };
    const nearLarge: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-50, 10, -10, 50), // nearest corner/wall at (-10, 10) -> ~14.14m
      minHeight: 2,
      height: 45,
    };

    const closest = findClosestBuilding({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [farSmall, nearLarge],
    });

    expect(closest).not.toBeNull();
    expect(closest!.distanceMeters).toBeCloseTo(Math.hypot(10, 10), 2);
    expect(closest!.feature.properties.height).toBe(45);
    expect(closest!.feature.properties.min_height).toBe(2);
  });

  it('returns distance 0 when the center dot is inside a building footprint', () => {
    const surrounding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-8, -8, 8, 8),
      minHeight: 0,
      height: 18,
    };
    const neighbor: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(20, -5, 30, 5),
      minHeight: 0,
      height: 10,
    };

    const closest = findClosestBuilding({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [neighbor, surrounding],
    });

    expect(closest).not.toBeNull();
    expect(closest!.distanceMeters).toBe(0);
    expect(closest!.feature.properties.height).toBe(18);
  });

  it('returns null when no buildings exist within range', () => {
    const veryFar: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(1500, -10, 1520, 10),
      minHeight: 0,
      height: 20,
    };

    expect(
      findClosestBuilding({
        observerLat: OBS_LAT,
        observerLng: OBS_LNG,
        buildings: [veryFar],
        maxRangeMeters: 1000,
      })
    ).toBeNull();
  });
});

describe('outsetRing2D and computeLocalObstaclesSignature', () => {
  it('expands a square ring outward symmetrically to eliminate 3D wall z-fighting', () => {
    const sq: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const expanded = outsetRing2D(sq, 0.2);
    const xs = expanded.map(([x]) => x);
    const ys = expanded.map(([, y]) => y);
    expect(Math.min(...xs)).toBeCloseTo(-0.2, 5);
    expect(Math.max(...xs)).toBeCloseTo(10.2, 5);
    expect(Math.min(...ys)).toBeCloseTo(-0.2, 5);
    expect(Math.max(...ys)).toBeCloseTo(10.2, 5);
  });

  it('produces identical local obstacle signatures when far-away tiles load or duplicate features appear', () => {
    const nearBuilding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(15, -10, 30, 10),
      minHeight: 0,
      height: 20,
    };
    const farBuilding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(1500, 1500, 1520, 1520),
      minHeight: 0,
      height: 30,
    };

    const sig1 = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [nearBuilding],
      streets: [],
    });
    const sig2 = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [nearBuilding, nearBuilding, farBuilding],
      streets: [],
    });

    expect(sig2).toBe(sig1);
  });
});
