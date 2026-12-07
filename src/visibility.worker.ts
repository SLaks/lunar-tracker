import {
  analyzeMoonVisibility,
  BuildingPrismLngLat,
  ClosestBuildingResult,
  findClosestBuilding,
  StreetCorridorLngLat,
  VisibilityAnalysisResult,
} from './visibility';

export interface VisibilityWorkerRequest {
  jobId: number;
  observerLat: number;
  observerLng: number;
  moonAltitudeDeg: number;
  moonAzimuthDeg: number;
  buildings: BuildingPrismLngLat[];
  streets: StreetCorridorLngLat[];
  obstaclesSignature?: string;
}

export interface VisibilityWorkerResponse {
  jobId: number;
  analysis: VisibilityAnalysisResult;
  closestBuilding: ClosestBuildingResult | null;
}

let cachedClosestKey = '';
let cachedClosestBuilding: ClosestBuildingResult | null = null;

self.onmessage = (event: MessageEvent<VisibilityWorkerRequest>) => {
  const {
    jobId,
    observerLat,
    observerLng,
    moonAltitudeDeg,
    moonAzimuthDeg,
    buildings,
    streets,
    obstaclesSignature,
  } = event.data;

  const analysis = analyzeMoonVisibility({
    observerLat,
    observerLng,
    moonAltitudeDeg,
    moonAzimuthDeg,
    buildings,
    streets,
  });

  // Reuse cached closest building when only the time/moon angle changed at the same spot & obstacles
  const closestKey = obstaclesSignature
    ? `${observerLat.toFixed(6)}:${observerLng.toFixed(6)}:${obstaclesSignature}`
    : '';
  let closestBuilding: ClosestBuildingResult | null;
  if (closestKey && closestKey === cachedClosestKey) {
    closestBuilding = cachedClosestBuilding;
  } else {
    closestBuilding = findClosestBuilding({
      observerLat,
      observerLng,
      buildings,
      outsetMeters: 0.15,
    });
    cachedClosestKey = closestKey;
    cachedClosestBuilding = closestBuilding;
  }

  const response: VisibilityWorkerResponse = {
    jobId,
    analysis,
    closestBuilding,
  };

  self.postMessage(response);
};
