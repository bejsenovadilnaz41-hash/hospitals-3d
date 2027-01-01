import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PATHS = {
  kmlPrimary: path.join(ROOT, 'source', 'original', 'Эвакогоспитали_Костаная.kml'),
  kmlSecondary: path.join(ROOT, 'source', 'original', 'только_мой_слой.kml'),
  docx: path.join(ROOT, 'source', 'original', 'информация.docx'),
  measurements: path.join(ROOT, 'analysis', 'models_measurements.json'),
  modelManifest: path.join(ROOT, 'src', 'models', 'manifest.json'),
  output: path.join(ROOT, 'src', 'data', 'hospitals', 'generated.json'),
};

function normalizeSpaces(text) {
  return text.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractHospitalNumber(rawName) {
  const normalized = normalizeSpaces(rawName);
  const match = normalized.match(/№\s*(\d+)/u);
  if (!match) {
    throw new Error(`Не удалось извлечь номер госпиталя из строки: "${rawName}"`);
  }
  return match[1];
}

function parseKml(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
  const result = new Map();

  for (const pm of placemarks) {
    const nameEl = pm.getElementsByTagName('name')[0];
    const descEl = pm.getElementsByTagName('description')[0];
    const coordsEl = pm.getElementsByTagName('coordinates')[0];

    if (!nameEl || !coordsEl) {
      throw new Error('В одном из Placemark отсутствуют <name> или <coordinates>.');
    }

    const rawName = nameEl.textContent ?? '';
    const id = extractHospitalNumber(rawName);
    const rawDesc = descEl?.textContent ?? '';
    const coordsRaw = (coordsEl.textContent ?? '').trim();
    const parts = coordsRaw.split(',').map((s) => s.trim());
    if (parts.length < 2) {
      throw new Error(`Некорректные координаты у госпиталя №${id}: "${coordsRaw}"`);
    }

    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      throw new Error(`Нечисловые координаты у госпиталя №${id}: "${coordsRaw}"`);
    }

    result.set(id, {
      id,
      rawName: normalizeSpaces(rawName),
      description: normalizeSpaces(rawDesc),
      coordinates: [lng, lat],
    });
  }

  return result;
}

function verifyKmlConsistency(primary, secondary) {
  if (primary.size !== secondary.size) {
    throw new Error(`Число меток в KML не совпадает: ${primary.size} и ${secondary.size}`);
  }
  for (const [id, item] of primary.entries()) {
    const other = secondary.get(id);
    if (!other) {
      throw new Error(`Госпиталь №${id} отсутствует во втором KML-файле.`);
    }
    if (
      item.coordinates[0] !== other.coordinates[0] ||
      item.coordinates[1] !== other.coordinates[1]
    ) {
      throw new Error(
        `Координаты госпиталя №${id} различаются между KML-файлами: ${item.coordinates} vs ${other.coordinates}`,
      );
    }
  }
}

async function parseDocxTable(docxPath) {
  const buffer = await fs.readFile(docxPath);
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('В архиве .docx не найден word/document.xml');
  }
  const xmlText = await docFile.async('string');
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');

  const tables = doc.getElementsByTagName('w:tbl');
  if (tables.length === 0) {
    throw new Error('В документе .docx не найдена таблица.');
  }

  const rows = Array.from(tables[0].getElementsByTagName('w:tr'));
  if (rows.length < 2) {
    throw new Error('Таблица в документе .docx содержит меньше двух строк.');
  }

  const records = new Map();

  // Пропускаем заголовок (индекс 0)
  for (let i = 1; i < rows.length; i += 1) {
    const cells = Array.from(rows[i].childNodes).filter((n) => n.nodeName === 'w:tc');
    const cellTexts = cells.map((cell) => {
      const paragraphs = Array.from(cell.childNodes).filter((n) => n.nodeName === 'w:p');
      const paragraphStrings = paragraphs
        .map((p) => {
          const textNodes = Array.from(p.getElementsByTagName('w:t'));
          return textNodes.map((t) => t.textContent ?? '').join('');
        })
        .map((s) => s.replace(/\u00A0/g, ' ').trim())
        .filter((s) => s.length > 0);
      return paragraphStrings.join(' ');
    });

    if (cellTexts.length < 5) {
      throw new Error(`Ожидалось 5 столбцов в строке ${i}, получено ${cellTexts.length}`);
    }

    const [rawNo, beds, dislocation, period, staff] = cellTexts;
    const id = extractHospitalNumber(rawNo);

    records.set(id, {
      id,
      rawNo,
      beds,
      dislocation,
      period,
      staff,
    });
  }

  return records;
}

function buildAddresses(id, docRow) {
  if (id === '3597') {
    // Согласно docs/DECISIONS.md п. 4: 4 адреса для 3 зданий хранятся отдельным списком без слияния
    return [
      {
        id: '3597-amangeldy-134',
        buildingName: 'Здание первой земской больницы',
        address: 'ул. Амангельды, 134',
        oldAddress: null,
        modernAddress: null,
        note: 'Указано в документе и подтверждено заказчиком (относится к № 3597).',
      },
      {
        id: '3597-1maya-111',
        buildingName: 'Больница им. Ленина',
        address: 'ул. 1 Мая, 111',
        oldAddress: 'ул. 1 Мая, 151 «А»',
        modernAddress: null,
        note: 'Старый адрес уточнён заказчиком: ул. 1 Мая, 151 «А».',
      },
      {
        id: '3597-lenina-100',
        buildingName: 'Роддом',
        address: 'ул. Ленина, 100',
        oldAddress: null,
        modernAddress: 'ул. Аль-Фараби',
        note: 'Ныне улица Аль-Фараби.',
      },
      {
        id: '3597-lenina-100a',
        buildingName: 'Пединститут',
        address: 'ул. Ленина, 100а',
        oldAddress: null,
        modernAddress: 'ул. Аль-Фараби',
        note: 'Ныне улица Аль-Фараби.',
      },
    ];
  }

  const singleAddressMap = {
    '2445': {
      id: '2445-tauelsizdik-114',
      buildingName: 'Бывшая вечерняя школа №1 (ныне центр обслуживания населения)',
      address: 'ул. Тауелсиздик, 114',
      oldAddress: null,
      modernAddress: null,
      note: null,
    },
    '2446': {
      id: '2446-pushkina-33',
      buildingName: 'Здание учительского института',
      address: 'ул. Пушкина, 33',
      oldAddress: null,
      modernAddress: null,
      note: null,
    },
    '3598': {
      id: '3598-nazarbayeva-68',
      buildingName: 'Здание государственной начальной школы (ныне КГКП Кустанайский колледж сферы обслуживания)',
      address: 'пр. Нурсултана Назарбаева, 68',
      oldAddress: null,
      modernAddress: null,
      note: null,
    },
    '1864': {
      id: '1864-karabalyk',
      buildingName: 'Посёлок Комсомолец (Карабалык)',
      address: 'Поселок Комсомолец (Карабалык)',
      oldAddress: null,
      modernAddress: null,
      note: 'Карабалыкский район (за пределами карты г. Костаная).',
    },
  };

  const entry = singleAddressMap[id];
  if (entry) {
    return [entry];
  }

  return [
    {
      id: `${id}-dislocation`,
      buildingName: docRow.dislocation,
      address: docRow.dislocation,
      oldAddress: null,
      modernAddress: null,
      note: null,
    },
  ];
}

async function main() {
  const [kmlPrimaryRaw, kmlSecondaryRaw, docxRecords, measurementsRaw, manifestRaw] =
    await Promise.all([
      fs.readFile(PATHS.kmlPrimary, 'utf8'),
      fs.readFile(PATHS.kmlSecondary, 'utf8'),
      parseDocxTable(PATHS.docx),
      fs.readFile(PATHS.measurements, 'utf8'),
      fs.readFile(PATHS.modelManifest, 'utf8').catch(() => null),
    ]);

  const kmlPrimary = parseKml(kmlPrimaryRaw);
  const kmlSecondary = parseKml(kmlSecondaryRaw);
  verifyKmlConsistency(kmlPrimary, kmlSecondary);

  const measurements = JSON.parse(measurementsRaw);
  const modelManifest = manifestRaw ? JSON.parse(manifestRaw) : { models: {} };

  const orderedIds = ['2445', '2446', '3597', '3598', '1864'];
  const hospitals = [];

  for (const id of orderedIds) {
    const docRow = docxRecords.get(id);
    if (!docRow) {
      throw new Error(`В документе .docx не найден госпиталь №${id}`);
    }

    const kmlPoint = kmlPrimary.get(id) ?? null;
    const isKarabalyk = id === '1864';
    if (!isKarabalyk && !kmlPoint) {
      throw new Error(`В KML отсутствуют координаты для госпиталя №${id}`);
    }
    if (isKarabalyk && kmlPoint) {
      throw new Error('Госпиталь №1864 не должен иметь отметку в KML карты города.');
    }

    const m = measurements.models?.[id];
    const scaleDecision = m?.scale_decision;
    const glbInfo = modelManifest.models?.[id] ?? null;

    const dimensions = isKarabalyk || !m
      ? {
          lengthM: null,
          widthM: null,
          heightM: null,
          originalAsDrawnM: null,
          tzReferenceM: null,
          provisionalScaleK: null,
          isProvisional: false,
          note: 'Для госпиталя №1864 3D-модель не создаётся (решение заказчика от 17.12.2026).',
        }
      : {
          lengthM: glbInfo?.scaledM?.length ?? scaleDecision?.result_m?.length ?? null,
          widthM: glbInfo?.scaledM?.width ?? scaleDecision?.result_m?.width ?? null,
          heightM: glbInfo?.scaledM?.height ?? scaleDecision?.result_m?.height_total ?? null,
          originalAsDrawnM: glbInfo?.originalAsDrawnM ?? null,
          tzReferenceM: m.tz_target_m
            ? { length: m.tz_target_m.length, width: m.tz_target_m.width }
            : null,
          provisionalScaleK: glbInfo?.scaleK ?? scaleDecision?.provisional_k ?? null,
          isProvisional: true,
          note:
            glbInfo?.scaleBasis ??
            'Предварительные расчётные габариты при равномерном масштабе; ориентиры ТЗ не являются архивными параметрами и будут уточнены по контурам OSM и фотографиям.',
        };

    const staffNote =
      id === '2445'
        ? 'По уточнению заказчика (17.12.2026): оба названы начальниками эвакогоспиталя, с 1941 года указан Д. С. Кожекин; точная дата смены руководства в источнике не приведена.'
        : null;

    const sources = ['Государственный архив Костанайской области'];

    const interiorNote = isKarabalyk
      ? 'Госпиталь №1864 представлен исторической справкой вне карты и без 3D-модели.'
      : id === '3598'
        ? 'В исходной 3D-модели представлена только наружная оболочка здания; планы этажей ожидаются от заказчика.'
        : 'Планы этажей и фото интерьеров пока не добавлены; имеющиеся в 3D-модели перегородки носят предварительный характер (предположительно).';

    const modelRef = isKarabalyk
      ? {
          path: null,
          status: 'none',
          orientationStatus: 'not_applicable',
          azimuthDeg: null,
          azimuthSource: null,
          orientationConfirmedByPhoto: false,
          modelBuildingAddress: null,
          bytes: null,
          triangles: null,
          parts: [],
          note: '3D-модель не предусмотрена (Карабалыкский район).',
        }
      : glbInfo
        ? {
            path: glbInfo.modelUrl,
            status: 'ready',
            orientationStatus: glbInfo.orientationConfirmedByPhoto ? 'verified' : 'osm_preliminary',
            azimuthDeg: glbInfo.azimuthDeg,
            azimuthSource: glbInfo.azimuthSource,
            orientationConfirmedByPhoto: glbInfo.orientationConfirmedByPhoto,
            modelBuildingAddress:
              id === '3597'
                ? 'ул. Амангельды, 134 (Здание первой земской больницы — подтверждено заказчиком 25.12.2026)'
                : null,
            bytes: glbInfo.bytes,
            triangles: glbInfo.triangles,
            parts: glbInfo.parts,
            note: '3D-модель подключена в формате GLB; ориентация предварительно согласована с осью улицы в OpenStreetMap и подлежит проверке по фотографиям фасадов.',
          }
        : {
            path: null,
            status: 'pending_stage3',
            orientationStatus: 'unverified',
            azimuthDeg: null,
            azimuthSource: null,
            orientationConfirmedByPhoto: false,
            modelBuildingAddress: null,
            bytes: null,
            triangles: null,
            parts: [],
            note: 'Подключение 3D-модели запланировано на этапе 3.',
          };

    hospitals.push({
      id,
      number: id,
      name: `Эвакогоспиталь № ${id}`,
      coordinates: kmlPoint ? kmlPoint.coordinates : null,
      mapMarker: !isKarabalyk,
      locationScope: isKarabalyk ? 'karabalyk_district' : 'kostanay',
      multiBuildingCount: id === '3597' ? 3 : 1,
      multiBuildingConfirmed: id !== '3597',
      multiBuildingNote:
        id === '3597'
          ? 'Госпиталь развёрнут в трёх зданиях; приведено четыре адреса без объединения. По подтверждению заказчика (25.12.2026) 3D-модель относится к зданию по адресу ул. Амангельды, 134; исходная точка разметки KML на карте сохранена без изменений.'
          : null,
      addresses: buildAddresses(id, docRow),
      historical: {
        title: `Эвакуационный госпиталь № ${id}`,
        beds: docRow.beds,
        dislocation: docRow.dislocation,
        kmlDescription: kmlPoint ? kmlPoint.description : null,
        operationPeriod: docRow.period,
        staff: docRow.staff,
        staffNote,
        buildingHistory: '',
        patientCount: '',
        activityFeatures: '',
      },
      dimensions,
      model: modelRef,
      availableFloors: [],
      interior: {
        status: isKarabalyk ? 'none' : id === '3598' ? 'none' : 'hypothetical_in_model',
        isHypothetical: !isKarabalyk && id !== '3598',
        note: interiorNote,
      },
      photos: [],
      documents: [],
      sources,
    });
  }

  const dataset = {
    projectTitle: 'Эвакуационные госпитали Костанайской области в годы Второй мировой войны',
    sourceVerification: {
      kmlFilesConsistent: true,
      mappedHospitalsCount: hospitals.filter((h) => h.mapMarker).length,
      totalHospitalsCount: hospitals.length,
      coordinateOrder: 'lng_lat',
    },
    hospitals,
  };

  await fs.mkdir(path.dirname(PATHS.output), { recursive: true });
  await fs.writeFile(PATHS.output, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');
  console.log(
    `Generated ${hospitals.length} hospital records (${dataset.sourceVerification.mappedHospitalsCount} mapped on Kostanay map).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
