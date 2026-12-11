import { describe, expect, it } from 'vitest';
import {
  analyzeMoonVisibility,
  BuildingPrismLngLat,
  computeLocalObstaclesSignature,
  createCameraOcclusionChecker,
  distanceSqToSegment2D,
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

  it('keeps street signatures invariant to segment reversal and ignores far-away streets', () => {
    const mPerLng = getMetersPerDegLng(OBS_LAT);
    const pA = localMetersToLngLat(-10, 20, OBS_LNG, OBS_LAT, mPerLng);
    const pB = localMetersToLngLat(15, 35, OBS_LNG, OBS_LAT, mPerLng);
    const farA = localMetersToLngLat(500, 500, OBS_LNG, OBS_LAT, mPerLng);
    const farB = localMetersToLngLat(520, 520, OBS_LNG, OBS_LAT, mPerLng);

    const sForward: StreetCorridorLngLat = { lines: [[pA, pB]], halfWidthMeters: 3.5 };
    const sReverse: StreetCorridorLngLat = { lines: [[pB, pA]], halfWidthMeters: 3.5 };
    const sFar: StreetCorridorLngLat = { lines: [[farA, farB]], halfWidthMeters: 6 };
    const sPoly: StreetCorridorLngLat = {
      lines: [],
      polygons: [[metersBoxToLngLat(-5, -5, 5, 5)]],
      halfWidthMeters: 3.5,
    };

    const sigFwd = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [],
      streets: [sForward],
    });
    const sigRevAndFar = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [],
      streets: [sReverse, sFar],
    });
    const sigWithPoly = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [],
      streets: [sForward, sPoly],
    });

    expect(sigRevAndFar).toBe(sigFwd);
    expect(sigWithPoly).not.toBe(sigFwd);
  });
});

describe('additional visibility geometry, raycasting, shadow, and occlusion corner cases', () => {
  it('round-trips lngLatToLocalMeters and localMetersToLngLat accurately across hemispheres', () => {
    for (const [lat, lng] of [
      [0, 0],
      [40.7, -73.65],
      [-33.8688, 151.2093],
    ]) {
      const mPerLng = getMetersPerDegLng(lat);
      const [x, y] = [123.45, -67.89];
      const [outLng, outLat] = localMetersToLngLat(x, y, lng, lat, mPerLng);
      const [backX, backY] = lngLatToLocalMeters(outLng, outLat, lng, lat, mPerLng);
      expect(backX).toBeCloseTo(x, 6);
      expect(backY).toBeCloseTo(y, 6);
    }
  });

  it('distanceSqToSegment2D handles interior projections, endpoint clamping, and degenerate zero-length segments', () => {
    expect(distanceSqToSegment2D(5, 3, 0, 0, 10, 0)).toBeCloseTo(9, 6);
    expect(distanceSqToSegment2D(-3, 4, 0, 0, 10, 0)).toBeCloseTo(25, 6);
    expect(distanceSqToSegment2D(13, 4, 0, 0, 10, 0)).toBeCloseTo(25, 6);
    expect(distanceSqToSegment2D(3, 4, 0, 0, 0, 0)).toBeCloseTo(25, 6);
  });

  it('isPointInRings2D handles concave L-shapes, courtyard holes, and ignores rings with < 3 vertices', () => {
    const lShape: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 4],
      [4, 4],
      [4, 10],
      [0, 10],
    ];
    expect(isPointInRings2D(2, 2, [lShape])).toBe(true);
    expect(isPointInRings2D(2, 8, [lShape])).toBe(true);
    expect(isPointInRings2D(8, 8, [lShape])).toBe(false);

    const outer: [number, number][] = [
      [-10, -10],
      [10, -10],
      [10, 10],
      [-10, 10],
    ];
    const hole: [number, number][] = [
      [-4, -4],
      [4, -4],
      [4, 4],
      [-4, 4],
    ];
    expect(isPointInRings2D(0, 0, [outer, hole])).toBe(false);
    expect(isPointInRings2D(7, 0, [outer, hole])).toBe(true);
    expect(isPointInRings2D(0, 0, [[[0, 0], [5, 5]]])).toBe(false);
  });

  it('getStreetHalfWidthMeters maps all vehicular/transit classes and returns null for pedestrian/unknown inputs', () => {
    expect(getStreetHalfWidthMeters('trunk')).toBe(9);
    expect(getStreetHalfWidthMeters('secondary')).toBe(6);
    expect(getStreetHalfWidthMeters('tertiary')).toBe(4.5);
    expect(getStreetHalfWidthMeters('track')).toBe(2.5);
    expect(getStreetHalfWidthMeters('raceway')).toBe(2.5);
    expect(getStreetHalfWidthMeters('busway')).toBe(2.5);
    expect(getStreetHalfWidthMeters('rail')).toBe(3.5);
    expect(getStreetHalfWidthMeters('transit')).toBe(3.5);
    expect(getStreetHalfWidthMeters('footway')).toBeNull();
    expect(getStreetHalfWidthMeters('pedestrian')).toBeNull();
    expect(getStreetHalfWidthMeters('cycleway')).toBeNull();
    expect(getStreetHalfWidthMeters(null)).toBeNull();
    expect(getStreetHalfWidthMeters(undefined)).toBeNull();
    expect(getStreetHalfWidthMeters(42)).toBeNull();
  });

  it('outsetRing2D handles CW/CCW windings, inward contraction, acute miter clamping, zero outset, and degenerate rings', () => {
    const cwSquare: [number, number][] = [
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0],
      [0, 0],
    ];
    expect(outsetRing2D(cwSquare, 0)).toBe(cwSquare);
    expect(outsetRing2D([[0, 0], [1, 1]], 0.5)).toHaveLength(2);
    const collinear: [number, number][] = [[0, 0], [5, 0], [10, 0]];
    expect(outsetRing2D(collinear, 0.5)).toBe(collinear);

    // CW square still expands outward with positive outset and contracts inward with negative outset
    const expandedCw = outsetRing2D(cwSquare, 0.5);
    expect(Math.min(...expandedCw.map(([x]) => x))).toBeCloseTo(-0.5, 5);
    expect(Math.max(...expandedCw.map(([x]) => x))).toBeCloseTo(10.5, 5);

    const contractedCw = outsetRing2D(cwSquare, -0.5);
    expect(Math.min(...contractedCw.map(([x]) => x))).toBeCloseTo(0.5, 5);
    expect(Math.max(...contractedCw.map(([x]) => x))).toBeCloseTo(9.5, 5);

    // Very sharp needle vertex gets miter-clamped to <= 2.5 * outsetMeters
    const sharpNeedle: [number, number][] = [
      [0, 0],
      [100, 0.2],
      [0, 0.4],
    ];
    const outsetNeedle = outsetRing2D(sharpNeedle, 1.0);
    const tipDisplacement = Math.hypot(outsetNeedle[1][0] - 100, outsetNeedle[1][1] - 0.2);
    expect(tipDisplacement).toBeLessThanOrEqual(2.501);
  });

  it('intersectRayWithBuildingPrism handles axis-aligned rays, maxDistance, inside-footprint origins, skybridges, and concave U-shapes', () => {
    const box = makeLocalBox(-10, 20, 10, 40, 0, 25);
    // tanAlt <= 0 or origin above roof -> null
    expect(intersectRayWithBuildingPrism(0, 0, 0, 0, 1, 0, box)).toBeNull();
    expect(intersectRayWithBuildingPrism(0, 0, 30, 0, 1, 0.5, box)).toBeNull();

    // Pure North ray (hx === 0): hits at y=20; outside X slab returns null
    expect(intersectRayWithBuildingPrism(0, 0, 0, 0, 1, 0.5, box)).toBeCloseTo(20, 5);
    expect(intersectRayWithBuildingPrism(15, 0, 0, 0, 1, 0.5, box)).toBeNull();
    // Respects maxDistance cutoff
    expect(intersectRayWithBuildingPrism(0, 0, 0, 0, 1, 0.5, box, 15)).toBeNull();

    // Ray starting inside a ground building hits immediately at s = 0
    const groundAtOrigin = makeLocalBox(-10, -10, 10, 10, 0, 20);
    expect(intersectRayWithBuildingPrism(0, 0, 1, 1, 0, 0.5, groundAtOrigin)).toBeCloseTo(0, 5);

    // Ray starting underneath an elevated skybridge hits its underside at s = (minHeight - oz)/tanAlt
    const overheadBridge = makeLocalBox(-10, -10, 30, 10, 10, 18);
    expect(intersectRayWithBuildingPrism(0, 0, 0, 1, 0, 0.5, overheadBridge)).toBeCloseTo(20, 5);

    // Concave U-shaped building: ray crosses left arm, exits gap, crosses right arm
    const uBuilding: LocalBuildingPrism = {
      outerRing: [
        [10, -20],
        [50, -20],
        [50, 20],
        [35, 20],
        [35, -5],
        [25, -5],
        [25, 20],
        [10, 20],
      ],
      holes: [],
      minHeight: 0,
      height: 25,
      xMin: 10,
      xMax: 50,
      yMin: -20,
      yMax: 20,
    };
    // Ray along y=10 enters left arm at x=10 (z=5 < 25)
    expect(intersectRayWithBuildingPrism(0, 10, 0, 1, 0, 0.5, uBuilding)).toBeCloseTo(10, 5);
    // Starting inside the U-gap at (30, 10) hits right arm at s = 5 (x=35)
    expect(intersectRayWithBuildingPrism(30, 10, 0, 1, 0, 0.5, uBuilding)).toBeCloseTo(5, 5);
  });

  it('analyzeMoonVisibility handles zenith, concave & courtyard buildings, skybridges, elevated eye height, street polygons, and full obstruction', () => {
    const mPerLng = getMetersPerDegLng(OBS_LAT);

    // Exact zenith (90°) returns clear view immediately
    const zenithRes = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 90,
      moonAzimuthDeg: 180,
      buildings: [{ outerRing: metersBoxToLngLat(10, -10, 20, 10), minHeight: 0, height: 50 }],
      streets: [],
    });
    expect(zenithRes.isMoonAboveHorizon).toBe(true);
    expect(zenithRes.isObserverObstructed).toBe(false);

    // Elevated observer eye height (rooftop 15m) clears a 12m building that blocks ground level
    const lowBuilding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(15, -10, 25, 10),
      minHeight: 0,
      height: 12,
    };
    expect(
      analyzeMoonVisibility({
        observerLat: OBS_LAT,
        observerLng: OBS_LNG,
        moonAltitudeDeg: 20,
        moonAzimuthDeg: 90,
        buildings: [lowBuilding],
        streets: [],
        observerEyeHeightMeters: 0,
      }).isObserverObstructed
    ).toBe(true);
    expect(
      analyzeMoonVisibility({
        observerLat: OBS_LAT,
        observerLng: OBS_LNG,
        moonAltitudeDeg: 20,
        moonAzimuthDeg: 90,
        buildings: [lowBuilding],
        streets: [],
        observerEyeHeightMeters: 15,
      }).isObserverObstructed
    ).toBe(false);

    // Concave L-building + courtyard building + elevated skybridge + polygon street plaza + zero-length street cap
    const lRing = [
      [15, -15],
      [35, -15],
      [35, -5],
      [25, -5],
      [25, 15],
      [15, 15],
      [15, -15],
    ].map(([x, y]) => localMetersToLngLat(x, y, OBS_LNG, OBS_LAT, mPerLng));

    const courtyardBuilding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-45, 20, -15, 50),
      holes: [metersBoxToLngLat(-38, 27, -22, 43)],
      minHeight: 0,
      height: 20,
    };
    const skybridge: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-10, -40, 10, -25),
      minHeight: 10,
      height: 18,
    };
    const invalidBuilding: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(5, 5, 10, 10),
      minHeight: 20,
      height: 10, // invalid height <= minHeight
    };
    const streetWithPolyAndZeroLen: StreetCorridorLngLat = {
      lines: [[localMetersToLngLat(-5, 35, OBS_LNG, OBS_LAT, mPerLng), localMetersToLngLat(-5, 35, OBS_LNG, OBS_LAT, mPerLng)]],
      polygons: [[metersBoxToLngLat(-5, -35, 5, -25)]],
      halfWidthMeters: 3.5,
    };

    const complexRes = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 90,
      buildings: [
        { outerRing: lRing, minHeight: 0, height: 30 },
        courtyardBuilding,
        skybridge,
        invalidBuilding,
      ],
      streets: [streetWithPolyAndZeroLen],
      searchRadiusMeters: 60,
    });
    expect(complexRes.isObserverObstructed).toBe(true);
    expect(complexRes.highlightFeatures.length).toBeGreaterThan(0);
    expect(complexRes.unobstructedAreaSqMeters).toBeGreaterThan(0);

    // Completely enclosing mega-building leaves zero clear area inside search circle
    const megaCover: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-100, -100, 100, 100),
      minHeight: 0,
      height: 80,
    };
    const blockedAll = analyzeMoonVisibility({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 90,
      buildings: [megaCover],
      streets: [],
      searchRadiusMeters: 40,
    });
    expect(blockedAll.isObserverObstructed).toBe(true);
    expect(blockedAll.unobstructedAreaSqMeters).toBe(0);
    expect(blockedAll.unobstructedCellCount).toBe(0);
    expect(blockedAll.highlightFeatures).toHaveLength(0);
  });

  it('findClosestBuilding handles courtyard holes, outsetMeters=0 ring closure, and invalid/empty building lists', () => {
    const mPerLng = getMetersPerDegLng(OBS_LAT);
    expect(
      findClosestBuilding({ observerLat: OBS_LAT, observerLng: OBS_LNG, buildings: [] })
    ).toBeNull();

    // Observer stands inside a courtyard hole [-10, 10]^2 of a building [-30, 30]^2 -> distance is 10m to inner wall (NOT 0!)
    const donut: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-30, -30, 30, 30).slice(0, 4), // intentionally unclosed
      holes: [metersBoxToLngLat(-10, -10, 10, 10).slice(0, 4)],
      minHeight: 0,
      height: 22,
    };

    const withOutset = findClosestBuilding({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [donut],
      outsetMeters: 0.2,
    });
    expect(withOutset).not.toBeNull();
    expect(withOutset!.distanceMeters).toBeCloseTo(10, 1);
    expect(withOutset!.feature.geometry.coordinates).toHaveLength(2); // outer + hole

    // Hole should contract inward (from [-10,10] to [-9.8,9.8]) so courtyard highlight walls don't z-fight
    const holeLocal = withOutset!.feature.geometry.coordinates[1].map(([lng, lat]) =>
      lngLatToLocalMeters(lng, lat, OBS_LNG, OBS_LAT, mPerLng)
    );
    expect(Math.max(...holeLocal.map(([x]) => x))).toBeCloseTo(9.8, 2);

    // outsetMeters = 0 preserves raw vertices and guarantees ring closure
    const withoutOutset = findClosestBuilding({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [donut],
      outsetMeters: 0,
    });
    const outerCoords = withoutOutset!.feature.geometry.coordinates[0];
    expect(outerCoords[0]).toEqual(outerCoords[outerCoords.length - 1]);
  });

  it('createCameraOcclusionChecker excludes containing buildings, allows overhead views, and checks segment bounds accurately', () => {
    // Empty buildings -> never occluded
    const emptyChecker = createCameraOcclusionChecker({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [],
    });
    expect(emptyChecker([50, 50, 80])).toBe(false);

    // Building containing observer (0, 0) is excluded, while external building at East x in [20, 35], height 30m occludes low East cameras
    const containing: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(-8, -8, 8, 8),
      minHeight: 0,
      height: 20,
    };
    const eastWall: BuildingPrismLngLat = {
      outerRing: metersBoxToLngLat(20, -15, 35, 15),
      minHeight: 0,
      height: 30,
    };
    const isOccluded = createCameraOcclusionChecker({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [containing, eastWall],
    });

    // Camera directly overhead is never occluded
    expect(isOccluded([0, 0, 100])).toBe(false);
    // Camera at or below spot height (dz <= 0) is occluded
    expect(isOccluded([40, 0, 1.0])).toBe(true);
    expect(isOccluded([40, 0, -5])).toBe(true);
    // Low camera behind eastWall is occluded (ray at x=20 has z = 1 + 20/80 * 39 = 10.75 < 30)
    expect(isOccluded([80, 0, 40])).toBe(true);
    // High camera clearing over eastWall is NOT occluded (at x=20, z = 1 + 20/40 * 99 = 50.5 > 30)
    expect(isOccluded([40, 0, 100])).toBe(false);
    // Camera in FRONT of eastWall (at x=15) is NOT occluded by a building behind the camera
    expect(isOccluded([15, 0, 20])).toBe(false);
    // Camera to the West (opposite side) is NOT occluded
    expect(isOccluded([-80, 0, 40])).toBe(false);
  });
});

