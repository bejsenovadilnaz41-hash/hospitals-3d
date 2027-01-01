import type { MedicHospitalScope, MedicPhotoRecord } from '../data/medics/types';

const DB_NAME = 'kostanay-hospitals-medics-db';
const DB_VERSION = 1;
const STORE_NAME = 'medics';

function openMedicsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступна в этом окружении.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Ошибка открытия IndexedDB'));
  });
}

export async function loadLocalMedics(): Promise<MedicPhotoRecord[]> {
  try {
    const db = await openMedicsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as MedicPhotoRecord[]) ?? [];
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(items);
      };
      req.onerror = () => reject(req.error ?? new Error('Ошибка чтения базы фотоархива'));
    });
  } catch {
    return [];
  }
}

export async function saveLocalMedic(record: MedicPhotoRecord): Promise<void> {
  const db = await openMedicsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Ошибка сохранения записи'));
  });
}

export async function deleteLocalMedic(id: string): Promise<void> {
  const db = await openMedicsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Ошибка удаления записи'));
  });
}

export function fileToOptimizedDataUrl(
  file: File,
  maxDimension = 1280,
  jpegQuality = 0.85,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать выбранный файл изображения.'));
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => reject(new Error('Файл не является корректным изображением.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, jpegQuality));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

const VALID_SCOPES = new Set<MedicHospitalScope>([
  '2445',
  '2446',
  '3597',
  '3598',
  '1864',
  'general',
]);

export function serializeMedicsArchive(records: MedicPhotoRecord[]): string {
  const normalized = records.map((r) => ({
    ...r,
    origin: 'published' as const,
  }));
  return `${JSON.stringify({ items: normalized }, null, 2)}\n`;
}

export function parseMedicsArchiveJson(rawJson: string): MedicPhotoRecord[] {
  const parsed = JSON.parse(rawJson) as { items?: unknown };
  if (!parsed || !Array.isArray(parsed.items)) {
    throw new Error('Некорректный формат JSON: ожидается объект с массивом items.');
  }

  const valid: MedicPhotoRecord[] = [];
  for (const item of parsed.items) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Record<string, unknown>;
    const fullName = typeof obj.fullName === 'string' ? obj.fullName.trim() : '';
    const imageDataUrl = typeof obj.imageDataUrl === 'string' ? obj.imageDataUrl.trim() : '';
    if (!fullName || !imageDataUrl) continue;

    const scopeRaw = typeof obj.hospitalId === 'string' ? obj.hospitalId : 'general';
    const hospitalId: MedicHospitalScope = VALID_SCOPES.has(scopeRaw as MedicHospitalScope)
      ? (scopeRaw as MedicHospitalScope)
      : 'general';

    valid.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : `imported-${Date.now()}-${valid.length}`,
      hospitalId,
      fullName,
      roleOrRank: typeof obj.roleOrRank === 'string' ? obj.roleOrRank.trim() : '',
      photoCaption: typeof obj.photoCaption === 'string' ? obj.photoCaption.trim() : '',
      yearsOrDate: typeof obj.yearsOrDate === 'string' ? obj.yearsOrDate.trim() : '',
      biography: typeof obj.biography === 'string' ? obj.biography.trim() : '',
      source:
        typeof obj.source === 'string' && obj.source.trim()
          ? obj.source.trim()
          : 'Государственный архив Костанайской области',
      imageDataUrl,
      fileName: typeof obj.fileName === 'string' ? obj.fileName : 'photo.jpg',
      origin: 'local_browser',
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }

  return valid;
}
