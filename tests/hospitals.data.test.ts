import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';
import {
  allHospitals,
  hospitalsDataset,
  mappedHospitals,
  outsideMapHospitals,
} from '../src/data/hospitals';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

async function readKmlCoords(relativePath: string): Promise<Map<string, [number, number]>> {
  const xmlText = await fs.readFile(path.join(ROOT, relativePath), 'utf8');
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
  const map = new Map<string, [number, number]>();

  for (const pm of placemarks) {
    const rawName = (pm.getElementsByTagName('name')[0]?.textContent ?? '').replace(/\u00A0/g, ' ');
    const numMatch = rawName.match(/№\s*(\d+)/u);
    if (!numMatch) {
      throw new Error(`Не найден номер госпиталя в KML: ${rawName}`);
    }
    const coordsText = (pm.getElementsByTagName('coordinates')[0]?.textContent ?? '').trim();
    const [lngStr, latStr] = coordsText.split(',').map((s) => s.trim());
    map.set(numMatch[1], [Number(lngStr), Number(latStr)]);
  }

  return map;
}

async function readDocxTextByHospital(): Promise<
  Map<string, { beds: string; dislocation: string; period: string; staff: string }>
> {
  const buffer = await fs.readFile(path.join(ROOT, 'source', 'original', 'информация.docx'));
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    throw new Error('word/document.xml missing');
  }
  const doc = new DOMParser().parseFromString(docXml, 'text/xml');
  const table = doc.getElementsByTagName('w:tbl')[0];
  const rows = Array.from(table.getElementsByTagName('w:tr'));
  const map = new Map<string, { beds: string; dislocation: string; period: string; staff: string }>();

  for (let i = 1; i < rows.length; i += 1) {
    const cells = Array.from(rows[i].childNodes).filter(
      (n): n is Element => n.nodeName === 'w:tc',
    );
    const values = cells.map((cell) => {
      const paragraphs = Array.from(cell.childNodes).filter(
        (n): n is Element => n.nodeName === 'w:p',
      );
      return paragraphs
        .map((p) =>
          Array.from(p.getElementsByTagName('w:t'))
            .map((t) => t.textContent ?? '')
            .join('')
            .replace(/\u00A0/g, ' ')
            .trim(),
        )
        .filter((s) => s.length > 0)
        .join(' ');
    });

    const numMatch = values[0].match(/№\s*(\d+)/u);
    if (!numMatch) {
      throw new Error(`Не найден номер госпиталя в docx: ${values[0]}`);
    }
    map.set(numMatch[1], {
      beds: values[1],
      dislocation: values[2],
      period: values[3],
      staff: values[4],
    });
  }

  return map;
}

describe('Данные эвакогоспиталей (generated.json)', () => {
  it('содержит 4 госпиталя на карте Костаная и 1 отдельную справку (№ 1864)', () => {
    expect(hospitalsDataset.sourceVerification.kmlFilesConsistent).toBe(true);
    expect(allHospitals).toHaveLength(5);
    expect(mappedHospitals.map((h) => h.id)).toEqual(['2445', '2446', '3597', '3598']);
    expect(outsideMapHospitals.map((h) => h.id)).toEqual(['1864']);
  });

  it('координаты в точности совпадают с обоими KML-файлами в порядке [долгота, широта]', async () => {
    const primary = await readKmlCoords('source/original/Эвакогоспитали_Костаная.kml');
    const secondary = await readKmlCoords('source/original/только_мой_слой.kml');

    expect(primary.size).toBe(4);
    expect(secondary.size).toBe(4);

    for (const hospital of mappedHospitals) {
      const pCoords = primary.get(hospital.id);
      const sCoords = secondary.get(hospital.id);
      expect(pCoords).toBeDefined();
      expect(sCoords).toBeDefined();
      expect(hospital.coordinates).toEqual(pCoords);
      expect(hospital.coordinates).toEqual(sCoords);
      // Для Костаная: долгота ~63.6°, широта ~53.2°
      expect(hospital.coordinates![0]).toBeGreaterThan(63);
      expect(hospital.coordinates![0]).toBeLessThan(64);
      expect(hospital.coordinates![1]).toBeGreaterThan(53);
      expect(hospital.coordinates![1]).toBeLessThan(54);
    }

    const karabalyk = outsideMapHospitals[0];
    expect(karabalyk.id).toBe('1864');
    expect(karabalyk.mapMarker).toBe(false);
    expect(karabalyk.coordinates).toBeNull();
    expect(karabalyk.model.status).toBe('none');
  });

  it('дословно переносит исторические сведения из информация.docx', async () => {
    const docData = await readDocxTextByHospital();
    expect(docData.size).toBe(5);

    for (const hospital of allHospitals) {
      const row = docData.get(hospital.id);
      expect(row).toBeDefined();
      expect(hospital.historical.beds).toBe(row!.beds);
      expect(hospital.historical.dislocation).toBe(row!.dislocation);
      expect(hospital.historical.operationPeriod).toBe(row!.period);
      expect(hospital.historical.staff).toBe(row!.staff);
    }
  });

  it('хранит адреса госпиталя № 3597 раздельным списком без слияния (DECISIONS.md п. 4)', () => {
    const h3597 = allHospitals.find((h) => h.id === '3597');
    expect(h3597).toBeDefined();
    expect(h3597!.multiBuildingCount).toBe(3);
    expect(h3597!.multiBuildingConfirmed).toBe(false);
    expect(h3597!.addresses).toHaveLength(4);
    expect(h3597!.addresses.map((a) => a.address)).toEqual([
      'ул. Амангельды, 134',
      'ул. 1 Мая, 111',
      'ул. Ленина, 100',
      'ул. Ленина, 100а',
    ]);
    expect(h3597!.addresses[1].oldAddress).toBe('ул. 1 Мая, 151 «А»');
  });

  it('содержит в источниках везде только «Государственный архив Костанайской области»', () => {
    for (const hospital of allHospitals) {
      expect(hospital.sources).toEqual(['Государственный архив Костанайской области']);
    }
  });

  it('не содержит локальных путей к файлам в опубликованном наборе данных (ТЗ §16.8)', () => {
    const serialized = JSON.stringify(hospitalsDataset);
    expect(serialized).not.toMatch(/[A-Za-z]:\\/);
    expect(serialized).not.toContain('OneDrive');
    expect(serialized).not.toContain('source/original');
    expect(serialized).not.toContain('.skp');
    expect(serialized).not.toContain('.docx');
    expect(serialized).not.toContain('.kml');
  });
});
