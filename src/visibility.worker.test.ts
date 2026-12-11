import { describe, expect, it } from 'vitest';
import {
  BuildingPrismLngLat,
  computeLocalObstaclesSignature,
  getMetersPerDegLng,
  localMetersToLngLat,
} from './visibility';
import { createVisibilityWorkerProcessor } from './visibility.worker';

const OBS_LAT = 40.7;
const OBS_LNG = -73.65;

function makeBox(xMin: number, yMin: number, xMax: number, yMax: number, height: number): BuildingPrismLngLat {
  const mPerLng = getMetersPerDegLng(OBS_LAT);
  return {
    outerRing: [
      localMetersToLngLat(xMin, yMin, OBS_LNG, OBS_LAT, mPerLng),
      localMetersToLngLat(xMax, yMin, OBS_LNG, OBS_LAT, mPerLng),
      localMetersToLngLat(xMax, yMax, OBS_LNG, OBS_LAT, mPerLng),
      localMetersToLngLat(xMin, yMax, OBS_LNG, OBS_LAT, mPerLng),
      localMetersToLngLat(xMin, yMin, OBS_LNG, OBS_LAT, mPerLng),
    ],
    minHeight: 0,
    height,
  };
}

describe('createVisibilityWorkerProcessor', () => {
  it('echoes jobId, computes visibility & closest building, and reuses cached closestBuilding when only moon angles change', () => {
    const process = createVisibilityWorkerProcessor();
    const eastTower = makeBox(20, -10, 35, 10, 30);
    const buildings = [eastTower];
    const sig = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings,
      streets: [],
    });

    const first = process({
      jobId: 1,
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 90, // East -> blocked by eastTower
      buildings,
      streets: [],
      obstaclesSignature: sig,
    });

    expect(first.jobId).toBe(1);
    expect(first.analysis.isObserverObstructed).toBe(true);
    expect(first.closestBuilding).not.toBeNull();
    expect(first.closestBuilding!.distanceMeters).toBeCloseTo(20, 1);

    // Same observer + obstaclesSignature, different moon azimuth (West -> clear view)
    const second = process({
      jobId: 2,
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 25,
      moonAzimuthDeg: 270,
      buildings,
      streets: [],
      obstaclesSignature: sig,
    });

    expect(second.jobId).toBe(2);
    expect(second.analysis.isObserverObstructed).toBe(false);
    // Exact same cached closestBuilding object reference reused without recomputing
    expect(second.closestBuilding).toBe(first.closestBuilding);
  });

  it('invalidates cached closestBuilding when observer moves, signature changes, or signature is omitted', () => {
    const process = createVisibilityWorkerProcessor();
    const towerA = makeBox(20, -10, 35, 10, 30);
    const towerB = makeBox(-12, -5, -6, 5, 15);
    const sigA = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [towerA],
      streets: [],
    });
    const sigAB = computeLocalObstaclesSignature({
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      buildings: [towerA, towerB],
      streets: [],
    });

    const r1 = process({
      jobId: 10,
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 20,
      moonAzimuthDeg: 90,
      buildings: [towerA],
      streets: [],
      obstaclesSignature: sigA,
    });
    expect(r1.closestBuilding!.distanceMeters).toBeCloseTo(20, 1);

    // Signature changes (closer tower added) -> recomputes closestBuilding
    const r2 = process({
      jobId: 11,
      observerLat: OBS_LAT,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 20,
      moonAzimuthDeg: 90,
      buildings: [towerA, towerB],
      streets: [],
      obstaclesSignature: sigAB,
    });
    expect(r2.closestBuilding).not.toBe(r1.closestBuilding);
    expect(r2.closestBuilding!.distanceMeters).toBeCloseTo(6, 1);

    // Observer moves slightly -> cache key changes even if same signature string is passed
    const r3 = process({
      jobId: 12,
      observerLat: OBS_LAT + 0.001,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 20,
      moonAzimuthDeg: 90,
      buildings: [towerA, towerB],
      streets: [],
      obstaclesSignature: sigAB,
    });
    expect(r3.closestBuilding).not.toBe(r2.closestBuilding);

    // Omitting obstaclesSignature disables caching and recomputes freshly
    const r4 = process({
      jobId: 13,
      observerLat: OBS_LAT + 0.001,
      observerLng: OBS_LNG,
      moonAltitudeDeg: 20,
      moonAzimuthDeg: 90,
      buildings: [],
      streets: [],
    });
    expect(r4.closestBuilding).toBeNull();
  });
});
