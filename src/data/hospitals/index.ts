import rawDataset from './generated.json';
import type { HospitalRecord, HospitalsDataset } from './types';

export * from './types';

export const hospitalsDataset: HospitalsDataset = rawDataset as HospitalsDataset;

export const allHospitals: HospitalRecord[] = hospitalsDataset.hospitals;

export const mappedHospitals: HospitalRecord[] = allHospitals.filter(
  (h): h is HospitalRecord & { coordinates: [number, number] } =>
    h.mapMarker && Array.isArray(h.coordinates) && h.coordinates.length === 2,
);

export const outsideMapHospitals: HospitalRecord[] = allHospitals.filter(
  (h) => !h.mapMarker,
);

export function findHospitalById(id: string | null): HospitalRecord | null {
  if (!id) return null;
  return allHospitals.find((h) => h.id === id) ?? null;
}
