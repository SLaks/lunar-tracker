import { difference, type Geom } from 'polyclip-ts';
import { azimuthAltitudeToEnu } from './lunar';

const DEG_TO_RAD = Math.PI / 180;
const METERS_PER_DEGREE_LAT = 111320;
const EARTH_EQUATORIAL_CIRCUMFERENCE = 40075000;

type Ring2D = [number, number][];
type Poly2D = Ring2D[];
type MultiPoly2D = Poly2D[];

export interface BuildingPrismLngLat {
  outerRing: [number, number][];
  holes?: [number, number][][];
  minHeight: number;
  height: number;
}

export interface StreetCorridorLngLat {
  lines: [number, number][][];
  polygons?: [number, number][][][];
  halfWidthMeters: number;
}

export interface LocalBuildingPrism {
  outerRing: [number, number][];
  holes: [number, number][][];
  minHeight: number;
  height: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface LocalStreetSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  halfWidth: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface LocalStreetPolygon {
  rings: [number, number][][];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface GeoJsonPolygonFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: {
    type: 'Polygon';
    coordinates: [number, number][][];
  };
}

export interface VisibilityAnalysisResult {
  isMoonAboveHorizon: boolean;
  isObserverObstructed: boolean;
  firstHitDistanceMeters: number | null;
  highlightFeatures: GeoJsonPolygonFeature[];
  unobstructedCellCount: number;
  unobstructedAreaSqMeters: number;
}

export function getMetersPerDegLng(lat: number): number {
  return (EARTH_EQUATORIAL_CIRCUMFERENCE * Math.cos(lat * DEG_TO_RAD)) / 360;
}

export function lngLatToLocalMeters(
  lng: number,
  lat: number,
  originLng: number,
  originLat: number,
  metersPerDegLng: number
): [number, number] {
  return [
    (lng - originLng) * metersPerDegLng,
    (lat - originLat) * METERS_PER_DEGREE_LAT,
  ];
}

export function localMetersToLngLat(
  x: number,
  y: number,
  originLng: number,
  originLat: number,
  metersPerDegLng: number
): [number, number] {
  return [
    originLng + x / metersPerDegLng,
    originLat + y / METERS_PER_DEGREE_LAT,
  ];
}

export function getStreetHalfWidthMeters(streetClass: unknown): number | null {
  switch (streetClass) {
    case 'motorway':
    case 'trunk':
      return 9;
    case 'primary':
    case 'secondary':
      return 6;
    case 'tertiary':
      return 4.5;
    case 'minor':
      return 3.5;
    case 'service':
    case 'track':
    case 'raceway':
    case 'busway':
      return 2.5;
    case 'rail':
    case 'transit':
      return 3.5;
    default:
      return null;
  }
}

export function isPointInRings2D(
  px: number,
  py: number,
  rings: [number, number][][]
): boolean {
  let inside = false;
  for (const ring of rings) {
    const n = ring.length;
    if (n < 3) continue;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = ring[j];
      const [bx, by] = ring[i];
      if ((ay > py) !== (by > py)) {
        const intersectX = ax + ((py - ay) * (bx - ax)) / (by - ay);
        if (px < intersectX) {
          inside = !inside;
        }
      }
    }
  }
  return inside;
}

export function distanceSqToSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-12) {
    return wx * wx + wy * wy;
  }
  let t = (wx * vx + wy * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = wx - t * vx;
  const dy = wy - t * vy;
  return dx * dx + dy * dy;
}

function quantizeMeters(v: number): number {
  return Math.round(v * 100) / 100;
}

function signedRingArea(ring: Ring2D): number {
  const n = ring.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum * 0.5;
}

function cleanClosedRing(ring: Ring2D, minArea = 0.05): Ring2D | null {
  if (ring.length < 3) return null;
  const out: Ring2D = [];
  for (let i = 0; i < ring.length; i++) {
    const x = quantizeMeters(ring[i][0]);
    const y = quantizeMeters(ring[i][1]);
    if (out.length === 0 || out[out.length - 1][0] !== x || out[out.length - 1][1] !== y) {
      out.push([x, y]);
    }
  }
  if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) {
    out.pop();
  }
  if (out.length < 3) return null;
  if (Math.abs(signedRingArea(out)) < minArea) return null;
  out.push([out[0][0], out[0][1]]);
  return out;
}

function isConvexRing(ring: Ring2D): boolean {
  const n = ring.length;
  if (n < 3) return false;
  // Ignore closing duplicate vertex if present
  const count =
    ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1] ? n - 1 : n;
  if (count < 3) return false;

  let sign = 0;
  for (let i = 0; i < count; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % count];
    const c = ring[(i + 2) % count];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) > 1e-6) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return sign !== 0;
}

function computeConvexHull(points: Ring2D): Ring2D {
  const pts = points
    .map(([x, y]): [number, number] => [quantizeMeters(x), quantizeMeters(y)])
    .sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));

  const unique: Ring2D = [];
  for (const p of pts) {
    if (
      unique.length === 0 ||
      unique[unique.length - 1][0] !== p[0] ||
      unique[unique.length - 1][1] !== p[1]
    ) {
      unique.push(p);
    }
  }
  if (unique.length < 3) return unique;

  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: Ring2D = [];
  for (const p of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Ring2D = [];
  for (let i = unique.length - 1; i >= 0; i--) {
    const p = unique[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  upper.pop();
  lower.pop();
  const hull = lower.concat(upper);
  if (hull.length >= 3) {
    hull.push([hull[0][0], hull[0][1]]);
  }
  return hull;
}

function buildCircleRing(radius: number, segments = 48): Ring2D {
  const ring: Ring2D = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    ring.push([quantizeMeters(Math.cos(angle) * radius), quantizeMeters(Math.sin(angle) * radius)]);
  }
  ring.push([ring[0][0], ring[0][1]]);
  return ring;
}

/**
 * Builds a smooth stadium (capsule) polygon around a street centerline segment
 * with straight parallel edges at +/-halfWidth and semicircular end caps so
 * consecutive segments join smoothly with zero jaggedness or miter spikes.
 */
function buildStreetSegmentStadium(seg: LocalStreetSegment, capSteps = 4): Poly2D | null {
  const dx = seg.bx - seg.ax;
  const dy = seg.by - seg.ay;
  const len = Math.hypot(dx, dy);
  const w = seg.halfWidth;
  if (w <= 0.05) return null;

  const ring: Ring2D = [];
  if (len < 0.05) {
    const steps = capSteps * 2;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ring.push([quantizeMeters(seg.ax + Math.cos(a) * w), quantizeMeters(seg.ay + Math.sin(a) * w)]);
    }
  } else {
    const ux = dx / len;
    const uy = dy / len;
    // Right-hand outward normal
    const nx = uy;
    const ny = -ux;
    const baseAngle = Math.atan2(ny, nx);

    // Cap around B from baseAngle to baseAngle + PI (CCW)
    for (let i = 0; i <= capSteps; i++) {
      const a = baseAngle + (i / capSteps) * Math.PI;
      ring.push([quantizeMeters(seg.bx + Math.cos(a) * w), quantizeMeters(seg.by + Math.sin(a) * w)]);
    }
    // Cap around A from baseAngle + PI to baseAngle + 2*PI (CCW)
    for (let i = 0; i <= capSteps; i++) {
      const a = baseAngle + Math.PI + (i / capSteps) * Math.PI;
      ring.push([quantizeMeters(seg.ax + Math.cos(a) * w), quantizeMeters(seg.ay + Math.sin(a) * w)]);
    }
  }

  const cleaned = cleanClosedRing(ring, 0.05);
  return cleaned ? [cleaned] : null;
}

/**
 * Expands (or contracts if negative) a simple 2D polygon ring outward by `outsetMeters`
 * using miter-clamped edge normals. Used to prevent coplanar 3D wall z-fighting on
 * highlighted buildings.
 */
export function outsetRing2D(ring: Ring2D, outsetMeters: number): Ring2D {
  if (outsetMeters === 0 || ring.length < 3) return ring;

  const pts: Ring2D = [];
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = ring[i];
    if (pts.length === 0 || Math.hypot(x - pts[pts.length - 1][0], y - pts[pts.length - 1][1]) > 1e-4) {
      pts.push([x, y]);
    }
  }
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 1e-4) {
    pts.pop();
  }
  const n = pts.length;
  if (n < 3) return ring;

  const area = signedRingArea(pts);
  if (Math.abs(area) < 1e-6) return ring;
  // For CCW (area > 0), right-hand normal (dy, -dx) points outward; for CW (area < 0), (-dy, dx) points outward
  const normalSign = area > 0 ? 1 : -1;

  const edgeNormals: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    edgeNormals.push([(normalSign * dy) / len, (-normalSign * dx) / len]);
  }

  const maxMiter = Math.abs(outsetMeters) * 2.5;
  const out: Ring2D = [];
  for (let i = 0; i < n; i++) {
    const nPrev = edgeNormals[(i - 1 + n) % n];
    const nNext = edgeNormals[i];
    const bx = nPrev[0] + nNext[0];
    const by = nPrev[1] + nNext[1];
    const denom = 1 + (nPrev[0] * nNext[0] + nPrev[1] * nNext[1]);

    let ox: number;
    let oy: number;
    if (denom > 0.25) {
      ox = (bx * outsetMeters) / denom;
      oy = (by * outsetMeters) / denom;
      const mag = Math.hypot(ox, oy);
      if (mag > maxMiter) {
        const scale = maxMiter / mag;
        ox *= scale;
        oy *= scale;
      }
    } else {
      const bLen = Math.hypot(bx, by);
      if (bLen > 1e-6) {
        ox = (bx / bLen) * outsetMeters;
        oy = (by / bLen) * outsetMeters;
      } else {
        ox = nNext[0] * outsetMeters;
        oy = nNext[1] * outsetMeters;
      }
    }
    out.push([pts[i][0] + ox, pts[i][1] + oy]);
  }
  out.push([out[0][0], out[0][1]]);
  return out;
}

const RAY_CROSSINGS_SCRATCH: number[] = [];

/**
 * Tests whether a 3D ray from (ox, oy, oz) in unit horizontal direction (hx, hy)
 * with slope tanAlt = dz / horizontalDist intersects an extruded 2D polygon prism.
 * Returns the horizontal distance s >= 0 to the first intersection, or null if clear.
 */
export function intersectRayWithBuildingPrism(
  ox: number,
  oy: number,
  oz: number,
  hx: number,
  hy: number,
  tanAlt: number,
  prism: LocalBuildingPrism,
  maxDistance = Infinity
): number | null {
  if (tanAlt <= 0 || oz > prism.height) return null;

  // Fast 2D ray-AABB slab test + vertical elevation rejection before edge loops
  let tMin = 0;
  let tMax = maxDistance;
  const eps = 1e-6;

  if (Math.abs(hx) < 1e-12) {
    if (ox < prism.xMin - eps || ox > prism.xMax + eps) return null;
  } else {
    const invHx = 1 / hx;
    let t1 = (prism.xMin - eps - ox) * invHx;
    let t2 = (prism.xMax + eps - ox) * invHx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(hy) < 1e-12) {
    if (oy < prism.yMin - eps || oy > prism.yMax + eps) return null;
  } else {
    const invHy = 1 / hy;
    let t1 = (prism.yMin - eps - oy) * invHy;
    let t2 = (prism.yMax + eps - oy) * invHy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (oz + tMin * tanAlt > prism.height + eps) return null;
  if (tMax < Infinity && oz + tMax * tanAlt < prism.minHeight - eps) return null;

  const crossings = RAY_CROSSINGS_SCRATCH;
  crossings.length = 0;
  let behindCount = 0;

  const processRing = (ring: [number, number][]) => {
    const n = ring.length;
    if (n < 3) return;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = ring[j][0];
      const ay = ring[j][1];
      const bx = ring[i][0];
      const by = ring[i][1];
      const dA = (ax - ox) * -hy + (ay - oy) * hx;
      const dB = (bx - ox) * -hy + (by - oy) * hx;

      if ((dA > 0) !== (dB > 0)) {
        const vx = bx - ax;
        const vy = by - ay;
        const wx = ax - ox;
        const wy = ay - oy;
        const denom = hx * vy - hy * vx;
        const s = (wx * vy - wy * vx) / denom;
        if (s > 0) {
          crossings.push(s);
        } else {
          behindCount++;
        }
      }
    }
  };

  processRing(prism.outerRing);
  const holeCount = prism.holes.length;
  for (let h = 0; h < holeCount; h++) {
    processRing(prism.holes[h]);
  }

  if ((behindCount & 1) === 1) {
    crossings.push(0);
  }

  const len = crossings.length;
  if (len < 2) return null;
  if (len === 2) {
    if (crossings[0] > crossings[1]) {
      const tmp = crossings[0];
      crossings[0] = crossings[1];
      crossings[1] = tmp;
    }
  } else {
    crossings.sort((a, b) => a - b);
  }

  let earliestHit: number | null = null;
  const pairCount = len >> 1;
  for (let k = 0; k < pairCount; k++) {
    const sEnter = crossings[2 * k];
    const sExit = crossings[2 * k + 1];
    if (sExit <= 0) continue;
    if (sEnter >= maxDistance) break;

    const zEnter = oz + sEnter * tanAlt;
    const zExit = oz + sExit * tanAlt;

    if (zExit >= prism.minHeight && zEnter <= prism.height) {
      const sHit =
        zEnter >= prism.minHeight
          ? sEnter
          : Math.max(sEnter, (prism.minHeight - oz) / tanAlt);
      if (sHit < maxDistance && (earliestHit === null || sHit < earliestHit)) {
        earliestHit = sHit;
      }
    }
  }

  return earliestHit;
}

function buildLocalPrisms(
  buildings: BuildingPrismLngLat[],
  originLng: number,
  originLat: number,
  metersPerDegLng: number,
  maxDistanceMeters: number
): LocalBuildingPrism[] {
  const result: LocalBuildingPrism[] = [];
  const seen = new Set<string>();

  for (const b of buildings) {
    if (b.outerRing.length < 3 || b.height <= b.minHeight) continue;

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;

    const outerRing: [number, number][] = b.outerRing.map(([lng, lat]) => {
      const [x, y] = lngLatToLocalMeters(lng, lat, originLng, originLat, metersPerDegLng);
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
      return [x, y];
    });

    if (
      xMax < -maxDistanceMeters ||
      xMin > maxDistanceMeters ||
      yMax < -maxDistanceMeters ||
      yMin > maxDistanceMeters
    ) {
      continue;
    }

    // Deduplicate identical buildings returned across overlapping vector tiles
    const dedupKey = `${Math.round(xMin * 2)}:${Math.round(xMax * 2)}:${Math.round(yMin * 2)}:${Math.round(yMax * 2)}:${Math.round(b.height * 2)}:${Math.round(b.minHeight * 2)}:${outerRing.length}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const holes: [number, number][][] = (b.holes ?? [])
      .filter((h) => h.length >= 3)
      .map((hole) =>
        hole.map(([lng, lat]) =>
          lngLatToLocalMeters(lng, lat, originLng, originLat, metersPerDegLng)
        )
      );

    result.push({
      outerRing,
      holes,
      minHeight: b.minHeight,
      height: b.height,
      xMin,
      xMax,
      yMin,
      yMax,
    });
  }
  return result;
}

function buildLocalStreets(
  streets: StreetCorridorLngLat[],
  originLng: number,
  originLat: number,
  metersPerDegLng: number,
  searchRadiusWithPadding: number
): { segments: LocalStreetSegment[]; polygons: LocalStreetPolygon[] } {
  const segments: LocalStreetSegment[] = [];
  const polygons: LocalStreetPolygon[] = [];
  const seenSegs = new Set<string>();

  for (const s of streets) {
    const hw = s.halfWidthMeters;
    for (const line of s.lines) {
      if (line.length < 2) continue;
      let prev = lngLatToLocalMeters(line[0][0], line[0][1], originLng, originLat, metersPerDegLng);
      for (let i = 1; i < line.length; i++) {
        const curr = lngLatToLocalMeters(line[i][0], line[i][1], originLng, originLat, metersPerDegLng);
        const xMin = Math.min(prev[0], curr[0]) - hw;
        const xMax = Math.max(prev[0], curr[0]) + hw;
        const yMin = Math.min(prev[1], curr[1]) - hw;
        const yMax = Math.max(prev[1], curr[1]) + hw;
        if (
          xMax >= -searchRadiusWithPadding &&
          xMin <= searchRadiusWithPadding &&
          yMax >= -searchRadiusWithPadding &&
          yMin <= searchRadiusWithPadding
        ) {
          const axQ = Math.round(prev[0] * 10);
          const ayQ = Math.round(prev[1] * 10);
          const bxQ = Math.round(curr[0] * 10);
          const byQ = Math.round(curr[1] * 10);
          const forward = axQ < bxQ || (axQ === bxQ && ayQ <= byQ);
          const key = forward
            ? `${axQ}:${ayQ}:${bxQ}:${byQ}:${hw}`
            : `${bxQ}:${byQ}:${axQ}:${ayQ}:${hw}`;
          if (!seenSegs.has(key)) {
            seenSegs.add(key);
            segments.push({
              ax: prev[0],
              ay: prev[1],
              bx: curr[0],
              by: curr[1],
              halfWidth: hw,
              xMin,
              xMax,
              yMin,
              yMax,
            });
          }
        }
        prev = curr;
      }
    }

    if (s.polygons) {
      for (const poly of s.polygons) {
        if (poly.length === 0) continue;
        let xMin = Infinity;
        let xMax = -Infinity;
        let yMin = Infinity;
        let yMax = -Infinity;
        const rings = poly
          .filter((r) => r.length >= 3)
          .map((ring) =>
            ring.map(([lng, lat]): [number, number] => {
              const [x, y] = lngLatToLocalMeters(lng, lat, originLng, originLat, metersPerDegLng);
              if (x < xMin) xMin = x;
              if (x > xMax) xMax = x;
              if (y < yMin) yMin = y;
              if (y > yMax) yMax = y;
              return [x, y];
            })
          );
        if (
          rings.length > 0 &&
          xMax >= -searchRadiusWithPadding &&
          xMin <= searchRadiusWithPadding &&
          yMax >= -searchRadiusWithPadding &&
          yMin <= searchRadiusWithPadding
        ) {
          polygons.push({ rings, xMin, xMax, yMin, yMax });
        }
      }
    }
  }

  return { segments, polygons };
}

function buildBuildingShadowPolygons(
  prism: LocalBuildingPrism,
  hx: number,
  hy: number,
  tanAlt: number,
  observerEyeHeightMeters: number,
  searchRadiusMeters: number
): Poly2D[] {
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;

  for (const [x, y] of prism.outerRing) {
    const u = x * hx + y * hy;
    const v = -x * hy + y * hx;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }

  if (vMax < -searchRadiusMeters || vMin > searchRadiusMeters) {
    return [];
  }

  const rawLow = Math.max(0, prism.minHeight - observerEyeHeightMeters) / tanAlt;
  const rawHigh = Math.max(0, prism.height - observerEyeHeightMeters) / tanAlt;
  if (rawHigh <= rawLow + 1e-4) {
    return [];
  }

  // Only keep the portion of the shadow sweep that can overlap [-searchRadiusMeters, searchRadiusMeters]
  const sLow = Math.max(rawLow, uMin - searchRadiusMeters - 5);
  const sHigh = Math.min(rawHigh, uMax + searchRadiusMeters + 5);
  if (sHigh <= sLow + 1e-4) {
    return [];
  }

  const lowShiftX = -sLow * hx;
  const lowShiftY = -sLow * hy;
  const highShiftX = -sHigh * hx;
  const highShiftY = -sHigh * hy;

  // Fast path: convex building without holes -> single convex hull polygon
  if (prism.holes.length === 0 && isConvexRing(prism.outerRing)) {
    const hullInput: Ring2D = [];
    for (const [x, y] of prism.outerRing) {
      hullInput.push([x + lowShiftX, y + lowShiftY]);
      hullInput.push([x + highShiftX, y + highShiftY]);
    }
    const hull = computeConvexHull(hullInput);
    const cleaned = cleanClosedRing(hull, 0.05);
    return cleaned ? [[cleaned]] : [];
  }

  // General path: concave building or building with courtyard holes
  const out: Poly2D[] = [];
  const shiftPoly = (dx: number, dy: number): Poly2D | null => {
    const outer = cleanClosedRing(
      prism.outerRing.map(([x, y]): [number, number] => [x + dx, y + dy]),
      0.05
    );
    if (!outer) return null;
    const rings: Poly2D = [outer];
    for (const hole of prism.holes) {
      const cleanedHole = cleanClosedRing(
        hole.map(([x, y]): [number, number] => [x + dx, y + dy]),
        0.05
      );
      if (cleanedHole) rings.push(cleanedHole);
    }
    return rings;
  };

  const basePoly = shiftPoly(lowShiftX, lowShiftY);
  if (basePoly) out.push(basePoly);
  const roofPoly = shiftPoly(highShiftX, highShiftY);
  if (roofPoly) out.push(roofPoly);

  const allRings = prism.holes.length > 0 ? [prism.outerRing, ...prism.holes] : [prism.outerRing];
  for (const ring of allRings) {
    const n = ring.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = ring[j][0];
      const ay = ring[j][1];
      const bx = ring[i][0];
      const by = ring[i][1];
      const x1 = ax + lowShiftX;
      const y1 = ay + lowShiftY;
      const x2 = bx + lowShiftX;
      const y2 = by + lowShiftY;
      const x3 = bx + highShiftX;
      const y3 = by + highShiftY;
      const x4 = ax + highShiftX;
      const y4 = ay + highShiftY;
      // Skip shadow quads completely outside the search radius circle
      if (
        Math.max(x1, x2, x3, x4) < -searchRadiusMeters ||
        Math.min(x1, x2, x3, x4) > searchRadiusMeters ||
        Math.max(y1, y2, y3, y4) < -searchRadiusMeters ||
        Math.min(y1, y2, y3, y4) > searchRadiusMeters
      ) {
        continue;
      }
      const quad = cleanClosedRing(
        [
          [x1, y1],
          [x2, y2],
          [x3, y3],
          [x4, y4],
        ],
        0.05
      );
      if (quad) out.push([quad]);
    }
  }

  return out;
}

function safeSubtractPolygons(subject: Poly2D, clips: MultiPoly2D): MultiPoly2D {
  if (clips.length === 0) return [subject];
  try {
    return difference(subject, clips);
  } catch {
    // Fallback if a single malformed OSM polygon causes a precision error:
    // subtract clip polygons individually, skipping only any invalid one.
    let current: Geom = subject;
    for (const clip of clips) {
      try {
        const next = difference(current, clip);
        if (next.length === 0) return [];
        current = next;
      } catch {
        // Skip degenerate obstacle polygon
      }
    }
    return Array.isArray(current[0]?.[0]?.[0])
      ? (current as MultiPoly2D)
      : ([current] as MultiPoly2D);
  }
}

function computeMultiPolyArea(multiPoly: MultiPoly2D): number {
  let total = 0;
  for (const poly of multiPoly) {
    if (poly.length === 0) continue;
    let polyArea = Math.abs(signedRingArea(poly[0]));
    for (let i = 1; i < poly.length; i++) {
      polyArea -= Math.abs(signedRingArea(poly[i]));
    }
    if (polyArea > 0) total += polyArea;
  }
  return total;
}

/**
 * Computes a stable signature of only the obstacles near the observer in a single
 * allocation-free pass so panning/zooming far-away tiles does not trigger redundant
 * visibility recomputations or GeoJSON flashes.
 */
export function computeLocalObstaclesSignature(params: {
  observerLat: number;
  observerLng: number;
  buildings: BuildingPrismLngLat[];
  streets: StreetCorridorLngLat[];
  maxBuildingRangeMeters?: number;
  searchRadiusMeters?: number;
}): string {
  const {
    observerLat,
    observerLng,
    buildings,
    streets,
    maxBuildingRangeMeters = 800,
    searchRadiusMeters = 150,
  } = params;
  const metersPerDegLng = getMetersPerDegLng(observerLat);
  const streetPad = searchRadiusMeters + 10;

  let bCount = 0;
  let bHash = 0;
  const seenBuildings = new Set<string>();
  for (let bi = 0; bi < buildings.length; bi++) {
    const b = buildings[bi];
    const ring = b.outerRing;
    const n = ring.length;
    if (n < 3 || b.height <= b.minHeight) continue;

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = (ring[i][0] - observerLng) * metersPerDegLng;
      const y = (ring[i][1] - observerLat) * METERS_PER_DEGREE_LAT;
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }

    if (
      xMax < -maxBuildingRangeMeters ||
      xMin > maxBuildingRangeMeters ||
      yMax < -maxBuildingRangeMeters ||
      yMin > maxBuildingRangeMeters
    ) {
      continue;
    }

    const dedupKey = `${Math.round(xMin * 2)}:${Math.round(xMax * 2)}:${Math.round(yMin * 2)}:${Math.round(yMax * 2)}:${Math.round(b.height * 2)}:${Math.round(b.minHeight * 2)}:${n}`;
    if (seenBuildings.has(dedupKey)) continue;
    seenBuildings.add(dedupKey);

    bCount++;
    const h =
      (Math.round(xMin) * 73856093) ^
      (Math.round(yMin) * 19349663) ^
      (Math.round(b.height) * 83492791);
    bHash = (bHash + h) | 0;
  }

  let segCount = 0;
  let polyCount = 0;
  let sHash = 0;
  const seenSegs = new Set<string>();
  for (let si = 0; si < streets.length; si++) {
    const s = streets[si];
    const hw = s.halfWidthMeters;
    for (let li = 0; li < s.lines.length; li++) {
      const line = s.lines[li];
      if (line.length < 2) continue;
      let prevX = (line[0][0] - observerLng) * metersPerDegLng;
      let prevY = (line[0][1] - observerLat) * METERS_PER_DEGREE_LAT;
      for (let i = 1; i < line.length; i++) {
        const currX = (line[i][0] - observerLng) * metersPerDegLng;
        const currY = (line[i][1] - observerLat) * METERS_PER_DEGREE_LAT;
        const xMin = (prevX < currX ? prevX : currX) - hw;
        const xMax = (prevX > currX ? prevX : currX) + hw;
        const yMin = (prevY < currY ? prevY : currY) - hw;
        const yMax = (prevY > currY ? prevY : currY) + hw;
        if (xMax >= -streetPad && xMin <= streetPad && yMax >= -streetPad && yMin <= streetPad) {
          const axQ = Math.round(prevX * 10);
          const ayQ = Math.round(prevY * 10);
          const bxQ = Math.round(currX * 10);
          const byQ = Math.round(currY * 10);
          const forward = axQ < bxQ || (axQ === bxQ && ayQ <= byQ);
          const key = forward
            ? `${axQ}:${ayQ}:${bxQ}:${byQ}:${hw}`
            : `${bxQ}:${byQ}:${axQ}:${ayQ}:${hw}`;
          if (!seenSegs.has(key)) {
            seenSegs.add(key);
            segCount++;
            const h =
              (Math.round(prevX + currX) * 73856093) ^
              (Math.round(prevY + currY) * 19349663) ^
              (Math.round(hw * 10) * 83492791);
            sHash = (sHash + h) | 0;
          }
        }
        prevX = currX;
        prevY = currY;
      }
    }

    if (s.polygons) {
      for (let pi = 0; pi < s.polygons.length; pi++) {
        const poly = s.polygons[pi];
        if (poly.length === 0) continue;
        let xMin = Infinity;
        let xMax = -Infinity;
        let yMin = Infinity;
        let yMax = -Infinity;
        let hasValidRing = false;
        for (let ri = 0; ri < poly.length; ri++) {
          const ring = poly[ri];
          if (ring.length < 3) continue;
          hasValidRing = true;
          for (let i = 0; i < ring.length; i++) {
            const x = (ring[i][0] - observerLng) * metersPerDegLng;
            const y = (ring[i][1] - observerLat) * METERS_PER_DEGREE_LAT;
            if (x < xMin) xMin = x;
            if (x > xMax) xMax = x;
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
          }
        }
        if (hasValidRing && xMax >= -streetPad && xMin <= streetPad && yMax >= -streetPad && yMin <= streetPad) {
          polyCount++;
        }
      }
    }
  }

  return `${bCount}:${bHash}:${segCount}:${polyCount}:${sHash}`;
}

export function analyzeMoonVisibility(params: {
  observerLat: number;
  observerLng: number;
  moonAltitudeDeg: number;
  moonAzimuthDeg: number;
  buildings: BuildingPrismLngLat[];
  streets: StreetCorridorLngLat[];
  searchRadiusMeters?: number;
  cellSizeMeters?: number;
  observerEyeHeightMeters?: number;
}): VisibilityAnalysisResult {
  const {
    observerLat,
    observerLng,
    moonAltitudeDeg,
    moonAzimuthDeg,
    buildings,
    streets,
    searchRadiusMeters = 150,
    cellSizeMeters = 2.5,
    observerEyeHeightMeters = 0,
  } = params;

  if (moonAltitudeDeg <= 0) {
    return {
      isMoonAboveHorizon: false,
      isObserverObstructed: false,
      firstHitDistanceMeters: null,
      highlightFeatures: [],
      unobstructedCellCount: 0,
      unobstructedAreaSqMeters: 0,
    };
  }

  const [dirE, dirN, dirU] = azimuthAltitudeToEnu(moonAzimuthDeg, moonAltitudeDeg, 1);
  const horizLen = Math.hypot(dirE, dirN);
  if (horizLen <= 1e-9 || dirU <= 0) {
    return {
      isMoonAboveHorizon: true,
      isObserverObstructed: false,
      firstHitDistanceMeters: null,
      highlightFeatures: [],
      unobstructedCellCount: 0,
      unobstructedAreaSqMeters: 0,
    };
  }

  const hx = dirE / horizLen;
  const hy = dirN / horizLen;
  const tanAlt = dirU / horizLen;

  const metersPerDegLng = getMetersPerDegLng(observerLat);
  const maxBuildingRangeMeters = 800;
  const localPrisms = buildLocalPrisms(
    buildings,
    observerLng,
    observerLat,
    metersPerDegLng,
    maxBuildingRangeMeters
  );

  // 1. Check if the ray from the observer to the moon intersects any building
  let firstHitDistanceMeters: number | null = null;
  for (const prism of localPrisms) {
    const hit = intersectRayWithBuildingPrism(
      0,
      0,
      observerEyeHeightMeters,
      hx,
      hy,
      tanAlt,
      prism,
      firstHitDistanceMeters ?? Infinity
    );
    if (hit !== null && (firstHitDistanceMeters === null || hit < firstHitDistanceMeters)) {
      firstHitDistanceMeters = hit;
    }
  }

  if (firstHitDistanceMeters === null) {
    return {
      isMoonAboveHorizon: true,
      isObserverObstructed: false,
      firstHitDistanceMeters: null,
      highlightFeatures: [],
      unobstructedCellCount: 0,
      unobstructedAreaSqMeters: 0,
    };
  }

  // 2. Observer view is obstructed — compute exact smooth 2D vector clear areas
  // by subtracting building footprints, building 3D shadows, and smooth street ribbons
  // from the circular search area.
  const searchCircle: Poly2D = [buildCircleRing(searchRadiusMeters, 48)];
  const obstaclePolys: MultiPoly2D = [];

  for (const prism of localPrisms) {
    // Subtract exact 3D shadow cast onto the ground by this building
    const shadowPolys = buildBuildingShadowPolygons(
      prism,
      hx,
      hy,
      tanAlt,
      observerEyeHeightMeters,
      searchRadiusMeters
    );
    for (const sp of shadowPolys) {
      obstaclePolys.push(sp);
    }

    // If the building rests on the ground (minHeight <= eyeHeight), its shadow polygon
    // already includes the entire footprint (sLow = 0); skip emitting the duplicate footprint
    // to avoid redundant collinear edges during boolean clipping.
    const footprintAlreadyInShadow =
      shadowPolys.length > 0 && prism.minHeight <= observerEyeHeightMeters;

    if (
      !footprintAlreadyInShadow &&
      prism.xMax >= -searchRadiusMeters &&
      prism.xMin <= searchRadiusMeters &&
      prism.yMax >= -searchRadiusMeters &&
      prism.yMin <= searchRadiusMeters
    ) {
      const outer = cleanClosedRing(prism.outerRing, 0.05);
      if (outer) {
        const rings: Poly2D = [outer];
        for (const hole of prism.holes) {
          const cleanedHole = cleanClosedRing(hole, 0.05);
          if (cleanedHole) rings.push(cleanedHole);
        }
        obstaclePolys.push(rings);
      }
    }
  }

  // Subtract smooth curb-to-curb street corridors (leaving sidewalks clear & smooth)
  const { segments: streetSegments, polygons: streetPolygons } = buildLocalStreets(
    streets,
    observerLng,
    observerLat,
    metersPerDegLng,
    searchRadiusMeters + 10
  );

  for (const seg of streetSegments) {
    const stadium = buildStreetSegmentStadium(seg, 4);
    if (stadium) {
      obstaclePolys.push(stadium);
    }
  }

  for (const poly of streetPolygons) {
    const outer = cleanClosedRing(poly.rings[0], 0.05);
    if (outer) {
      const rings: Poly2D = [outer];
      for (let i = 1; i < poly.rings.length; i++) {
        const hole = cleanClosedRing(poly.rings[i], 0.05);
        if (hole) rings.push(hole);
      }
      obstaclePolys.push(rings);
    }
  }

  const clearMultiPoly = safeSubtractPolygons(searchCircle, obstaclePolys);
  const unobstructedAreaSqMeters = computeMultiPolyArea(clearMultiPoly);

  const highlightFeatures: GeoJsonPolygonFeature[] = [];
  for (const poly of clearMultiPoly) {
    if (poly.length === 0) continue;
    // Skip microscopic sliver polygons (< 0.25 sq m)
    if (Math.abs(signedRingArea(poly[0])) < 0.25) continue;

    const lngLatRings = poly.map((ring) =>
      ring.map(([x, y]) =>
        localMetersToLngLat(x, y, observerLng, observerLat, metersPerDegLng)
      )
    );
    highlightFeatures.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: lngLatRings,
      },
    });
  }

  const cellArea = Math.max(0.25, cellSizeMeters * cellSizeMeters);
  const unobstructedCellCount = Math.round(unobstructedAreaSqMeters / cellArea);

  return {
    isMoonAboveHorizon: true,
    isObserverObstructed: true,
    firstHitDistanceMeters,
    highlightFeatures,
    unobstructedCellCount,
    unobstructedAreaSqMeters,
  };
}

export interface ClosestBuildingResult {
  distanceMeters: number;
  feature: GeoJsonPolygonFeature;
}

export function findClosestBuilding(params: {
  observerLat: number;
  observerLng: number;
  buildings: BuildingPrismLngLat[];
  maxRangeMeters?: number;
  outsetMeters?: number;
}): ClosestBuildingResult | null {
  const {
    observerLat,
    observerLng,
    buildings,
    maxRangeMeters = 1000,
    outsetMeters = 0.15,
  } = params;
  const metersPerDegLng = getMetersPerDegLng(observerLat);

  let bestBuilding: BuildingPrismLngLat | null = null;
  let bestLocalOuter: Ring2D | null = null;
  let bestLocalHoles: Ring2D[] = [];
  let bestDistSq = maxRangeMeters * maxRangeMeters;

  for (const b of buildings) {
    const ring = b.outerRing;
    const n = ring.length;
    if (n < 3 || b.height <= b.minHeight) continue;

    // Scalar AABB pre-check eliminates >95% of buildings without allocating any arrays
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = (ring[i][0] - observerLng) * metersPerDegLng;
      const y = (ring[i][1] - observerLat) * METERS_PER_DEGREE_LAT;
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }

    const dxBox = 0 < xMin ? xMin : 0 > xMax ? -xMax : 0;
    const dyBox = 0 < yMin ? yMin : 0 > yMax ? -yMax : 0;
    if (dxBox * dxBox + dyBox * dyBox >= bestDistSq) {
      continue;
    }

    const localOuter: [number, number][] = ring.map(([lng, lat]) =>
      lngLatToLocalMeters(lng, lat, observerLng, observerLat, metersPerDegLng)
    );

    const localHoles = (b.holes ?? [])
      .filter((h) => h.length >= 3)
      .map((hole) =>
        hole.map(([lng, lat]) =>
          lngLatToLocalMeters(lng, lat, observerLng, observerLat, metersPerDegLng)
        )
      );
    const rings = localHoles.length > 0 ? [localOuter, ...localHoles] : [localOuter];

    if (isPointInRings2D(0, 0, rings)) {
      bestBuilding = b;
      bestLocalOuter = localOuter;
      bestLocalHoles = localHoles;
      bestDistSq = 0;
      break;
    }

    let minRingDistSq = Infinity;
    for (const ring of rings) {
      const n = ring.length;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const dSq = distanceSqToSegment2D(0, 0, ring[j][0], ring[j][1], ring[i][0], ring[i][1]);
        if (dSq < minRingDistSq) {
          minRingDistSq = dSq;
        }
      }
    }

    if (minRingDistSq < bestDistSq) {
      bestDistSq = minRingDistSq;
      bestBuilding = b;
      bestLocalOuter = localOuter;
      bestLocalHoles = localHoles;
    }
  }

  if (!bestBuilding || !bestLocalOuter) return null;

  const ensureClosedRing = (ring: [number, number][]): [number, number][] => {
    if (ring.length === 0) return ring;
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) return ring;
    return [...ring, first];
  };

  let coordinates: [number, number][][];
  if (outsetMeters > 0) {
    const outsetOuter = outsetRing2D(bestLocalOuter, outsetMeters);
    const outsetHoles = bestLocalHoles.map((hole) => outsetRing2D(hole, -outsetMeters));
    coordinates = [
      ensureClosedRing(
        outsetOuter.map(([x, y]) =>
          localMetersToLngLat(x, y, observerLng, observerLat, metersPerDegLng)
        )
      ),
      ...outsetHoles.map((hole) =>
        ensureClosedRing(
          hole.map(([x, y]) =>
            localMetersToLngLat(x, y, observerLng, observerLat, metersPerDegLng)
          )
        )
      ),
    ];
  } else {
    coordinates = [
      ensureClosedRing(bestBuilding.outerRing),
      ...(bestBuilding.holes ?? []).filter((h) => h.length >= 3).map(ensureClosedRing),
    ];
  }

  const distanceMeters = Math.sqrt(bestDistSq);

  return {
    distanceMeters,
    feature: {
      type: 'Feature',
      properties: {
        height: bestBuilding.height,
        min_height: bestBuilding.minHeight,
        distance_meters: distanceMeters,
      },
      geometry: {
        type: 'Polygon',
        coordinates,
      },
    },
  };
}

/**
 * Builds a fast local-prism occlusion predicate that tests whether any 3D building lies between
 * the observer's initial spot (0, 0, spotHeightMeters) and a candidate camera position in ENU meters.
 * Any building whose footprint strictly contains the initial spot itself is ignored because no
 * external camera angle can avoid a structure the marker is placed inside.
 */
export function createCameraOcclusionChecker(params: {
  observerLat: number;
  observerLng: number;
  buildings: BuildingPrismLngLat[];
  maxRangeMeters?: number;
  spotHeightMeters?: number;
}): (cameraPosEnu: [number, number, number]) => boolean {
  const {
    observerLat,
    observerLng,
    buildings,
    maxRangeMeters = 600,
    spotHeightMeters = 1.0,
  } = params;

  const metersPerDegLng = getMetersPerDegLng(observerLat);
  const allLocalPrisms = buildLocalPrisms(
    buildings,
    observerLng,
    observerLat,
    metersPerDegLng,
    maxRangeMeters
  );

  // Exclude any building whose footprint already contains the initial spot itself
  const candidatePrisms = allLocalPrisms.filter((prism) => {
    const rings = prism.holes.length > 0 ? [prism.outerRing, ...prism.holes] : [prism.outerRing];
    return !isPointInRings2D(0, 0, rings);
  });

  if (candidatePrisms.length === 0) {
    return () => false;
  }

  return (cameraPosEnu: [number, number, number]): boolean => {
    const [camE, camN, camU] = cameraPosEnu;
    const horizDist = Math.hypot(camE, camN);
    if (horizDist <= 1e-3) {
      // Camera directly overhead: no external building wall can block the spot
      return false;
    }

    const dz = camU - spotHeightMeters;
    if (dz <= 0) {
      return true;
    }

    const hx = camE / horizDist;
    const hy = camN / horizDist;
    const tanAlt = dz / horizDist;

    const rayXMin = Math.min(0, camE);
    const rayXMax = Math.max(0, camE);
    const rayYMin = Math.min(0, camN);
    const rayYMax = Math.max(0, camN);

    for (const prism of candidatePrisms) {
      if (
        prism.xMax < rayXMin ||
        prism.xMin > rayXMax ||
        prism.yMax < rayYMin ||
        prism.yMin > rayYMax
      ) {
        continue;
      }

      const hit = intersectRayWithBuildingPrism(
        0,
        0,
        spotHeightMeters,
        hx,
        hy,
        tanAlt,
        prism,
        horizDist - 0.5
      );
      // Treat any hit along the segment between initial spot and camera as occlusion
      if (hit !== null && hit < horizDist - 0.5) {
        return true;
      }
    }

    return false;
  };
}

