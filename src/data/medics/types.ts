export type MedicHospitalScope = '2445' | '2446' | '3597' | '3598' | '1864' | 'general';

export interface MedicPhotoRecord {
  id: string;
  hospitalId: MedicHospitalScope;
  fullName: string;
  roleOrRank: string;
  photoCaption: string;
  yearsOrDate: string;
  biography: string;
  source: string;
  imageDataUrl: string;
  fileName: string;
  origin: 'published' | 'local_browser';
  createdAt: string;
}

export interface PublishedMedicsManifest {
  items: MedicPhotoRecord[];
}
