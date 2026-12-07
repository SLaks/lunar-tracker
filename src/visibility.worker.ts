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
}

export interface VisibilityWorkerResponse {
  jobId: number;
  analysis: VisibilityAnalysisResult;
  closestBuilding: ClosestBuildingResult | null;
}

self.onmessage = (event: MessageEvent<VisibilityWorkerRequest>) => {
  const {
    jobId,
    observerLat,
    observerLng,
    moonAltitudeDeg,
    moonAzimuthDeg,
    buildings,
    streets,
  } = event.data;

  const analysis = analyzeMoonVisibility({
    observerLat,
    observerLng,
    moonAltitudeDeg,
    moonAzimuthDeg,
    buildings,
    streets,
  });

  const closestBuilding = findClosestBuilding({
    observerLat,
    observerLng,
    buildings,
    outsetMeters: 0.15,
  });

  const response: VisibilityWorkerResponse = {
    jobId,
    analysis,
    closestBuilding,
  };

  self.postMessage(response);
};
