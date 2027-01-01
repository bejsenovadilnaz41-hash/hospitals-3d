import type { CoordinatesLngLat, HospitalRecord } from '../data/hospitals/types';

export interface LngLatBoundsTuple {
  sw: CoordinatesLngLat;
  ne: CoordinatesLngLat;
}

/**
 * Исходный центр и охват карты Костаная по координатам отмеченных госпиталей.
 * Порядок координат: [долгота, широта] (для MapLibre GL JS).
 */
export const KOSTANAY_FALLBACK_CENTER: CoordinatesLngLat = [63.6382, 53.2189];
export const KOSTANAY_FALLBACK_ZOOM = 13.5;

export function computeHospitalsBounds(
  hospitals: ReadonlyArray<HospitalRecord>,
): LngLatBoundsTuple | null {
  const points = hospitals
    .filter((h) => h.mapMarker && h.coordinates !== null)
    .map((h) => h.coordinates as CoordinatesLngLat);

  if (points.length === 0) {
    return null;
  }

  let minLng = points[0][0];
  let maxLng = points[0][0];
  let minLat = points[0][1];
  let maxLat = points[0][1];

  for (const [lng, lat] of points) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  return {
    sw: [minLng, minLat],
    ne: [maxLng, maxLat],
  };
}
