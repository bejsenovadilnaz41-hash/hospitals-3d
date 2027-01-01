export type HospitalId = string;

export type CoordinatesLngLat = [number, number];

export interface HospitalAddressEntry {
  id: string;
  buildingName: string;
  address: string;
  oldAddress: string | null;
  modernAddress: string | null;
  note: string | null;
}

export interface HospitalHistoricalInfo {
  title: string;
  beds: string;
  dislocation: string;
  kmlDescription: string | null;
  /** Метка в UI строго «Период деятельности (развёртывания)» (DECISIONS.md п. 5). */
  operationPeriod: string;
  staff: string;
  staffNote: string | null;
  buildingHistory: string;
  patientCount: string;
  activityFeatures: string;
}

export interface HospitalDimensionsInfo {
  lengthM: number | null;
  widthM: number | null;
  heightM: number | null;
  originalAsDrawnM: {
    length: number;
    width: number;
    height: number;
  } | null;
  tzReferenceM: {
    length: number;
    width: number;
  } | null;
  provisionalScaleK: number | null;
  isProvisional: boolean;
  note: string;
}

export interface HospitalModelRef {
  path: string | null;
  status: 'pending_stage3' | 'ready' | 'none';
  orientationStatus: 'unverified' | 'osm_preliminary' | 'verified' | 'not_applicable';
  azimuthDeg: number | null;
  azimuthSource: string | null;
  orientationConfirmedByPhoto: boolean;
  modelBuildingAddress: string | null;
  bytes: number | null;
  triangles: number | null;
  parts: string[];
  note: string;
}

export interface HospitalMediaItem {
  id: string;
  title: string;
  url: string;
  dateOrYear: string | null;
  author: string | null;
  archiveReference: string | null;
  rights: string | null;
}

export interface HospitalInteriorInfo {
  status: 'none' | 'hypothetical_in_model' | 'verified';
  isHypothetical: boolean;
  note: string;
}

export interface HospitalRecord {
  id: HospitalId;
  number: string;
  name: string;
  coordinates: CoordinatesLngLat | null;
  mapMarker: boolean;
  locationScope: 'kostanay' | 'karabalyk_district';
  multiBuildingCount: number;
  multiBuildingConfirmed: boolean;
  multiBuildingNote: string | null;
  addresses: HospitalAddressEntry[];
  historical: HospitalHistoricalInfo;
  dimensions: HospitalDimensionsInfo;
  model: HospitalModelRef;
  availableFloors: number[];
  interior: HospitalInteriorInfo;
  photos: HospitalMediaItem[];
  documents: HospitalMediaItem[];
  sources: string[];
}

export interface HospitalsDataset {
  projectTitle: string;
  sourceVerification: {
    kmlFilesConsistent: boolean;
    mappedHospitalsCount: number;
    totalHospitalsCount: number;
    coordinateOrder: 'lng_lat';
  };
  hospitals: HospitalRecord[];
}
