import { describe, expect, it } from 'vitest';
import publishedMedics from '../src/data/medics/published.json';
import type { MedicPhotoRecord } from '../src/data/medics/types';
import { parseMedicsArchiveJson, serializeMedicsArchive } from '../src/utils/medicsDb';

describe('Архив фотографий и биографий медиков', () => {
  it('встроенный манифест изначально не содержит выдуманных биографий', () => {
    expect(Array.isArray(publishedMedics.items)).toBe(true);
    expect(publishedMedics.items).toHaveLength(0);
  });

  it('корректно сериализует и импортирует карточки медиков в JSON', () => {
    const sample: MedicPhotoRecord[] = [
      {
        id: 'test-medic-1',
        hospitalId: '3597',
        fullName: 'Мокроусов М. Ф.',
        roleOrRank: 'Начальник эвакогоспиталя, хирург',
        photoCaption: 'Фотография из архива',
        yearsOrDate: '1941 г.',
        biography: 'Пробная карточка для проверки экспорта и импорта.',
        source: 'Государственный архив Костанайской области',
        imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        fileName: 'mokrousov.png',
        origin: 'local_browser',
        createdAt: '2026-12-25T12:00:00.000Z',
      },
    ];

    const json = serializeMedicsArchive(sample);
    const parsed = parseMedicsArchiveJson(json);

    expect(parsed).toHaveLength(1);
    expect(parsed[0].fullName).toBe('Мокроусов М. Ф.');
    expect(parsed[0].hospitalId).toBe('3597');
    expect(parsed[0].source).toBe('Государственный архив Костанайской области');
  });
});
