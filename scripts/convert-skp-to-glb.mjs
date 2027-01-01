import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import earcut from 'earcut';
import { DOMParser } from '@xmldom/xmldom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const INCH_TO_METER = 0.0254;
const BRICK_MATERIAL_NAME = '[Brick Antique 01]';

/**
 * Конфигурация конвертации моделей (решения заказчика от 17.12.2026, 25.12.2026 и 01.01.2027):
 * - Масштаб только равномерный (одно число k на здание, пропорции не искажаются).
 * - Оригиналы в source/original/ только читаются и не изменяются.
 * - По уточнению заказчика (01.01.2027) все здания выполняются в кирпичной кладке,
 *   оконные проёмы заполняются рамами со стеклом, на входных порталах добавляются двери.
 */
const MODEL_SPECS = [
  {
    id: '2445',
    skpFile: 'госпиталь_2445.skp',
    glbFile: 'hospital-2445.glb',
    scaleK: 0.526,
    scaleBasis:
      'Предварительный равномерный коэффициент этапа 1 (k = 0,526); на этапе 4 проверить высоту по фотографиям (контур в OSM: 62,6 × 21,1 м, 2 этажа).',
    azimuthDeg: 221,
    azimuthSource: 'По оси ул. Тауелсиздик в OpenStreetMap (лицевой фасад к улице, ~221° ЮЗ); фото фасада ожидаются.',
    orientationConfirmedByPhoto: false,
    roofZInches: 1150,
    floorSplitZInches: 580,
    doors: [
      {
        portalXMin: 1541.7,
        portalXMax: 1943.9,
        portalZMin: 0,
        portalZMax: 533.4,
        xMin: 1645,
        xMax: 1840,
        y: 595,
        zMin: 0,
        zMax: 420,
        ny: -1,
        doubleLeaf: true,
      },
    ],
  },
  {
    id: '2446',
    skpFile: 'госпиталь_2446_1.skp',
    glbFile: 'hospital-2446.glb',
    scaleK: 0.845,
    scaleBasis:
      'Равномерный масштаб по контуру здания в OpenStreetMap (ул. Пушкина, 33: 29,6 × 28,6 м; k ≈ 0,845). Высоту уточнить по фотографиям на этапе 4.',
    azimuthDeg: 42,
    azimuthSource: 'По оси ул. Пушкина в OpenStreetMap (~42° СВ); расположение портика уточнить по фотографиям.',
    orientationConfirmedByPhoto: false,
    roofZInches: null,
    floorSplitZInches: 377,
    doors: [
      {
        portalXMin: 939.5,
        portalXMax: 1158.5,
        portalZMin: 51.8,
        portalZMax: 350,
        xMin: 992,
        xMax: 1106,
        y: 80,
        zMin: 51.8,
        zMax: 286,
        ny: -1,
        doubleLeaf: true,
      },
    ],
    stairs: [
      {
        xMin: 988,
        xMax: 1094,
        yFront: 62,
        yBack: 82,
        zBottom: 0,
        zTop: 51.8,
        steps: 4,
      },
    ],
  },
  {
    id: '3597',
    skpFile: 'госпиталь_3597_2.skp',
    glbFile: 'hospital-3597.glb',
    scaleK: 0.765,
    scaleBasis:
      'Равномерный коэффициент по площади ориентира для полной модели здания (k = 0,765 → 14,28 × 14,01 × 12,64 м). По уточнению заказчика (25.12.2026) модель относится к зданию на ул. Амангельды, 134.',
    azimuthDeg: 221,
    azimuthSource: 'По оси ул. Амангельды (ул. Амангельды, 134, Здание первой земской больницы) в OpenStreetMap (~221° ЮЗ); фото фасада ожидаются.',
    orientationConfirmedByPhoto: false,
    roofZInches: 565,
    floorSplitZInches: 276,
    doors: [
      {
        portalXMin: 571.3,
        portalXMax: 630.2,
        portalZMin: 16.5,
        portalZMax: 183.3,
        xMin: 571.3,
        xMax: 630.2,
        y: 254.7,
        zMin: 16.5,
        zMax: 183.3,
        ny: -1,
        doubleLeaf: true,
      },
    ],
  },
  {
    id: '3598',
    skpFile: 'госпиталь_3598.skp',
    glbFile: 'hospital-3598.glb',
    scaleK: 0.42,
    scaleBasis:
      'Равномерный масштаб k = 0,42: габариты модели (40,8 × 29,4 × 11,8 м) совпадают с контуром OpenStreetMap (41,5 × 28,4 м) и ориентиром ТЗ (40 × 30 м) в пределах ±4 %.',
    azimuthDeg: 218,
    azimuthSource: 'Согласовано с формой контура и осью пр. Нурсултана Назарбаева в OpenStreetMap (~218° ЮЗ); подтвердить по фотографиям.',
    orientationConfirmedByPhoto: false,
    roofZInches: 1020,
    floorSplitZInches: 435,
    patchNarrowSlits: true,
    extraFrontWindows: [
      { xMin: 1786.9, xMax: 1914.8, y: 2250, zMin: 120.8, zMax: 430.8 },
      { xMin: 2010.6, xMax: 2138.0, y: 2250, zMin: 117.6, zMax: 430.8 },
      { xMin: 2302.9, xMax: 2428.6, y: 2250, zMin: 144.0, zMax: 420.0 },
      { xMin: 2520.9, xMax: 2647.6, y: 2250, zMin: 144.0, zMax: 420.0 },
      { xMin: 2849.2, xMax: 2976.0, y: 2250, zMin: 122.1, zMax: 440.5 },
      { xMin: 3341.6, xMax: 3468.3, y: 2250, zMin: 144.0, zMax: 420.0 },
      { xMin: 3633.9, xMax: 3760.6, y: 2250, zMin: 144.0, zMax: 420.0 },
      { xMin: 3892.7, xMax: 4019.4, y: 2250, zMin: 144.0, zMax: 420.0 },
      { xMin: 4137.7, xMax: 4264.5, y: 2250, zMin: 144.0, zMax: 420.0 },
    ],
    doors: [
      {
        portalXMin: 3055.2,
        portalXMax: 3250.0,
        portalZMin: 128.1,
        portalZMax: 431.6,
        xMin: 3088,
        xMax: 3216,
        y: 2314,
        zMin: 128.1,
        zMax: 382,
        ny: -1,
        doubleLeaf: true,
      },
    ],
  },
];

// ---------- Парсер TLV-дерева .skp ----------

function readSeq(buf, start, end) {
  const out = [];
  let p = start;
  while (p < end) {
    if (end - p < 6) return null;
    const tag = buf.readUInt16LE(p);
    const len = buf.readUInt32LE(p + 2);
    const next = p + 6 + len;
    if (next > end) return null;
    out.push({ tag, o: p + 6, l: len });
    p = next;
  }
  return out;
}

function buildTree(buf, start, end) {
  const seq = readSeq(buf, start, end);
  if (seq === null) return null;
  return seq.map((node) => ({
    ...node,
    k: node.l >= 6 ? buildTree(buf, node.o, node.o + node.l) : null,
  }));
}

function sub(node, tag) {
  return (node?.k ?? []).filter((c) => c.tag === tag);
}

function readUIntVar(buf, o, l) {
  if (l <= 0 || l > 6) return null;
  return buf.readUIntLE(o, l);
}

function extractId(buf, node) {
  for (const child of node.k ?? []) {
    if (child.tag === 0x5dc) {
      const idNode = sub(child, 0x5de)[0];
      if (idNode) return readUIntVar(buf, idNode.o, idNode.l);
    }
    if (child.tag === 0x7d0) {
      const c5dc = sub(child, 0x5dc)[0];
      const idNode = c5dc ? sub(c5dc, 0x5de)[0] : null;
      if (idNode) return readUIntVar(buf, idNode.o, idNode.l);
    }
  }
  return null;
}

function parseMaterialTable(buf, root) {
  const matTable = sub(root, 0x1f7)[0];
  const materials = new Map();
  if (!matTable?.k) return materials;

  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.tag === 0x32c8) {
        const id = extractId(buf, n);
        const nameNode = sub(n, 0x32cc)[0];
        const name = nameNode
          ? buf.subarray(nameNode.o, nameNode.o + nameNode.l).toString('utf8')
          : null;
        if (id !== null && name) {
          materials.set(id, name);
        }
      } else if (n.k) {
        walk(n.k);
      }
    }
  };
  walk(matTable.k);
  return materials;
}

async function parseZipMaterials(zip, materialNames) {
  const out = new Map();
  for (const matName of new Set(materialNames)) {
    const xmlEntry = zip.file(`materials/${matName}/material.xml`);
    if (!xmlEntry) continue;
    const xmlText = await xmlEntry.async('string');
    const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    const matEl = doc.getElementsByTagName('mat:material')[0];
    if (!matEl) continue;

    const r = Number(matEl.getAttribute('colorRed') ?? 200) / 255;
    const g = Number(matEl.getAttribute('colorGreen') ?? 200) / 255;
    const b = Number(matEl.getAttribute('colorBlue') ?? 200) / 255;
    const hasTexture = matEl.getAttribute('hasTexture') === '1';

    let textureBytes = null;
    let textureMime = null;
    let xScale = 36;
    let yScale = 36;

    if (hasTexture) {
      const texEl = matEl.getElementsByTagName('mat:texture')[0];
      if (texEl) {
        const filename = texEl.getAttribute('textureFilename');
        xScale = Number(texEl.getAttribute('xScale') ?? 36) || 36;
        yScale = Number(texEl.getAttribute('yScale') ?? 36) || 36;
        if (filename) {
          const imgEntry = zip.file(`materials/${matName}/${filename}`);
          if (imgEntry) {
            textureBytes = await imgEntry.async('uint8array');
            textureMime = filename.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
          }
        }
      }
    }

    out.set(matName, {
      name: matName,
      baseColor: [r, g, b, 1],
      textureBytes,
      textureMime,
      xScale,
      yScale,
    });
  }
  return out;
}

function readModelGeometry(buf, root, matIdToName) {
  const f1f6 = sub(root, 0x1f6)[0];
  const ctx = sub(f1f6, 0x1388)[0];

  const vertices = new Map();
  for (const blk of sub(ctx, 0x1389)) {
    for (const v of sub(blk, 0x9c4)) {
      const id = extractId(buf, v);
      const posNode = sub(v, 0x9c5).find((c) => c.l === 24);
      if (id !== null && posNode) {
        vertices.set(id, [
          buf.readDoubleLE(posNode.o),
          buf.readDoubleLE(posNode.o + 8),
          buf.readDoubleLE(posNode.o + 16),
        ]);
      }
    }
  }

  const edges = new Map();
  for (const blk of sub(ctx, 0x138a)) {
    for (const e of sub(blk, 0xbb8)) {
      const id = extractId(buf, e);
      const v1Node = sub(e, 0xbb9)[0];
      const v2Node = sub(e, 0xbba)[0];
      if (id !== null && v1Node && v2Node) {
        edges.set(id, [
          readUIntVar(buf, v1Node.o, v1Node.l),
          readUIntVar(buf, v2Node.o, v2Node.l),
        ]);
      }
    }
  }

  const faces = [];
  for (const blk of sub(ctx, 0x138b)) {
    for (const f of sub(blk, 0xdac)) {
      const planeNode = sub(f, 0xdad).find((c) => c.l === 32);
      if (!planeNode) continue;
      const plane = [
        buf.readDoubleLE(planeNode.o),
        buf.readDoubleLE(planeNode.o + 8),
        buf.readDoubleLE(planeNode.o + 16),
        buf.readDoubleLE(planeNode.o + 24),
      ];

      const loops = [];
      for (const dae of sub(f, 0xdae)) {
        for (const lp of sub(dae, 0x1194)) {
          const pts = [];
          for (const w of lp.k ?? []) {
            for (const x of sub(w, 0xfa0)) {
              const eIdNode = sub(x, 0xfa1)[0];
              if (!eIdNode) continue;
              const edgeId = readUIntVar(buf, eIdNode.o, eIdNode.l);
              const flagNode = sub(x, 0xfa2)[0];
              const flag = flagNode ? buf[flagNode.o] : 0;
              const edge = edges.get(edgeId);
              if (!edge) continue;
              const vId = flag === 0 ? edge[0] : edge[1];
              const pt = vertices.get(vId);
              if (pt) pts.push(pt);
            }
          }
          if (pts.length >= 3) loops.push(pts);
        }
      }

      if (loops.length === 0) continue;

      const dafNode = sub(f, 0xdaf)[0];
      const dafId = dafNode ? readUIntVar(buf, dafNode.o, dafNode.l) : null;
      const n7d0 = sub(f, 0x7d0)[0];
      const n7d1 = n7d0 ? sub(n7d0, 0x7d1)[0] : null;
      const id7d1 = n7d1 ? readUIntVar(buf, n7d1.o, n7d1.l) : null;

      let materialName = null;
      if (dafId !== null && matIdToName.has(dafId)) {
        materialName = matIdToName.get(dafId);
      } else if (id7d1 !== null && matIdToName.has(id7d1)) {
        materialName = matIdToName.get(id7d1);
      }

      faces.push({ plane, loops, materialName });
    }
  }

  return { vertices, faces };
}

// ---------- Векторная математика и триангуляция ----------

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function faceBasis(normal) {
  const n = normalize(normal);
  const ref = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = normalize(cross(ref, n));
  const v = normalize(cross(n, u));
  return { n, u, v };
}

function classifyFacePart(face, spec) {
  const allPts = face.loops[0];
  let zSum = 0;
  for (const p of allPts) zSum += p[2];
  const zAvg = zSum / allPts.length;
  const nzAbs = Math.abs(face.plane[2]);

  if (spec.id === '2446') {
    if (nzAbs > 0.01 && nzAbs < 0.99) return 'крыша';
    if (face.materialName === '[Roofing Scalloped]') return 'крыша';
    return zAvg >= spec.floorSplitZInches ? 'этаж_2' : 'этаж_1';
  }

  if (spec.roofZInches !== null) {
    if (zAvg >= spec.roofZInches || (nzAbs > 0.01 && nzAbs < 0.99 && zAvg > spec.floorSplitZInches)) {
      return 'крыша';
    }
  }
  return zAvg >= spec.floorSplitZInches ? 'этаж_2' : 'этаж_1';
}

function resolveBrickMaterialKey(face) {
  const mat = face.materialName;
  if (mat === '[Cinder Block]') return BRICK_MATERIAL_NAME;
  if (mat && mat !== '<default>') return mat;

  const nzAbs = Math.abs(face.plane[2]);
  if (nzAbs > 0.99) return '__default_horizontal';
  if (nzAbs > 0.05) return '__default_sloped';

  // Вертикальная грань без материала: цокольные ступени оставляем каменными, все стены — кирпичными
  const zs = face.loops[0].map((p) => p[2]);
  const zMax = Math.max(...zs);
  const h = zMax - Math.min(...zs);
  if (zMax < 155 && h < 28) {
    return '__default_horizontal';
  }
  return BRICK_MATERIAL_NAME;
}

function triangulateFace(face, matInfo, cx, cy, minZ, scaleToMeters) {
  const { n, u, v } = faceBasis(face.plane);
  const flat2d = [];
  const pts3dRaw = [];
  const holeIndices = [];

  for (let li = 0; li < face.loops.length; li += 1) {
    const loop = face.loops[li];
    if (li > 0) {
      holeIndices.push(pts3dRaw.length);
    }
    for (const p of loop) {
      pts3dRaw.push(p);
      flat2d.push(dot(p, u), dot(p, v));
    }
  }

  const tris = earcut(flat2d, holeIndices.length > 0 ? holeIndices : undefined, 2);
  if (tris.length === 0) return null;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const isHorizontal = Math.abs(n[2]) > 0.99;
  const texUAxis = isHorizontal ? [1, 0, 0] : normalize(cross([0, 0, 1], n));
  const texVAxis = isHorizontal ? [0, 1, 0] : [0, 0, 1];
  const xScale = matInfo?.xScale ?? 36;
  const yScale = matInfo?.yScale ?? 36;

  const toGltfPos = (p) => [
    (p[0] - cx) * scaleToMeters,
    (p[2] - minZ) * scaleToMeters,
    -(p[1] - cy) * scaleToMeters,
  ];
  const nGltf = normalize([n[0], n[2], -n[1]]);

  for (let i = 0; i < pts3dRaw.length; i += 1) {
    const p = pts3dRaw[i];
    const gp = toGltfPos(p);
    positions.push(gp[0], gp[1], gp[2]);
    normals.push(nGltf[0], nGltf[1], nGltf[2]);
    uvs.push(dot(p, texUAxis) / xScale, 1 - dot(p, texVAxis) / yScale);
  }

  for (let t = 0; t < tris.length; t += 3) {
    const i0 = tris[t];
    let i1 = tris[t + 1];
    let i2 = tris[t + 2];

    const p0 = pts3dRaw[i0];
    const p1 = pts3dRaw[i1];
    const p2 = pts3dRaw[i2];
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const triN = cross(e1, e2);
    if (dot(triN, n) < 0) {
      [i1, i2] = [i2, i1];
    }
    indices.push(i0, i1, i2);
  }

  return { positions, normals, uvs, indices };
}

// ---------- Генерация 3D-окон и входных дверей (в координатах SketchUp до масштаба) ----------

function ensureBucket(partsMap, partName, matKey) {
  if (!partsMap.has(partName)) partsMap.set(partName, new Map());
  const bucketByMat = partsMap.get(partName);
  if (!bucketByMat.has(matKey)) {
    bucketByMat.set(matKey, {
      positions: [],
      normals: [],
      uvs: [],
      indices: [],
      vertexCount: 0,
    });
  }
  return bucketByMat.get(matKey);
}

/**
 * Добавляет ориентированный параллелепипед в системе координат SketchUp (дюймы)
 * вдоль горизонтальной оси uDir, нормали стены nDir и вертикали (0, 0, 1).
 */
function pushOrientedBox(bucket, originSkp, uDir, nDir, u0, u1, v0, v1, n0, n1, cx, cy, minZ, scaleToMeters) {
  const mkPt = (uu, vv, nn) => [
    originSkp[0] + uDir[0] * uu + nDir[0] * nn,
    originSkp[1] + uDir[1] * uu + nDir[1] * nn,
    originSkp[2] + vv,
  ];
  const toG = (p) => [
    (p[0] - cx) * scaleToMeters,
    (p[2] - minZ) * scaleToMeters,
    -(p[1] - cy) * scaleToMeters,
  ];

  // 8 углов в glTF
  const corners = [
    toG(mkPt(u0, v0, n0)), // 0
    toG(mkPt(u1, v0, n0)), // 1
    toG(mkPt(u1, v1, n0)), // 2
    toG(mkPt(u0, v1, n0)), // 3
    toG(mkPt(u0, v0, n1)), // 4
    toG(mkPt(u1, v0, n1)), // 5
    toG(mkPt(u1, v1, n1)), // 6
    toG(mkPt(u0, v1, n1)), // 7
  ];

  const quads = [
    [4, 5, 6, 7], // +nDir
    [1, 0, 3, 2], // -nDir
    [1, 5, 6, 2], // +uDir
    [0, 4, 7, 3], // -uDir
    [3, 2, 6, 7], // +Z
    [0, 1, 5, 4], // -Z
  ];

  for (const [a, b, c, d] of quads) {
    const pA = corners[a];
    const pB = corners[b];
    const pC = corners[c];
    const pD = corners[d];
    const nVec = normalize(
      cross(
        [pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]],
        [pC[0] - pA[0], pC[1] - pA[1], pC[2] - pA[2]],
      ),
    );
    const base = bucket.vertexCount;
    bucket.positions.push(...pA, ...pB, ...pC, ...pD);
    bucket.normals.push(...nVec, ...nVec, ...nVec, ...nVec);
    bucket.uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    bucket.vertexCount += 4;
  }
}

function addWindowsFromHoles(faces, spec, partsMap, cx, cy, minZ, scaleToMeters) {
  const candidates = [];

  for (const face of faces) {
    if (face.loops.length <= 1) continue;
    const [nx, ny, nz] = face.plane;
    if (Math.abs(nz) >= 0.2) continue;

    const nDir = normalize([nx, ny, 0]);
    const uDir = normalize([-nDir[1], nDir[0], 0]);

    for (let li = 1; li < face.loops.length; li += 1) {
      const pts = face.loops[li];
      let uMin = Infinity;
      let uMax = -Infinity;
      let zMin = Infinity;
      let zMax = -Infinity;
      let xSum = 0;
      let ySum = 0;

      for (const p of pts) {
        const uu = p[0] * uDir[0] + p[1] * uDir[1];
        if (uu < uMin) uMin = uu;
        if (uu > uMax) uMax = uu;
        if (p[2] < zMin) zMin = p[2];
        if (p[2] > zMax) zMax = p[2];
        xSum += p[0];
        ySum += p[1];
      }

      const spanW = uMax - uMin;
      const spanH = zMax - zMin;
      // Пропускаем мелкие декоративные квадраты/ниши
      if (spanH < 50 || spanW < 18) continue;

      const centerX = xSum / pts.length;
      const centerY = ySum / pts.length;
      const centerZ = (zMin + zMax) / 2;

      // Если включена заделка узких щелей возле наличников (№ 3598) — закладываем щель кирпичом
      if (spec.patchNarrowSlits && spanW < 36) {
        const brickBucket = ensureBucket(
          partsMap,
          centerZ >= spec.floorSplitZInches ? 'этаж_2' : 'этаж_1',
          BRICK_MATERIAL_NAME,
        );
        pushOrientedBox(
          brickBucket,
          [centerX, centerY, 0],
          uDir,
          nDir,
          -spanW / 2 - 0.5,
          spanW / 2 + 0.5,
          zMin - 0.5,
          zMax + 0.5,
          -4.0,
          0.0,
          cx,
          cy,
          minZ,
          scaleToMeters,
        );
        continue;
      }

      // На № 3598 для передних проёмов 1-го этажа окна строятся отдельным симметричным списком extraFrontWindows
      if (
        spec.extraFrontWindows &&
        centerY < 2330 &&
        centerZ < spec.floorSplitZInches
      ) {
        continue;
      }

      // Пропускаем дверной проём (туда ставим дверь и заполнение портала)
      const isDoorOpening = (spec.doors ?? []).some(
        (d) =>
          centerX >= (d.portalXMin ?? d.xMin) - 10 &&
          centerX <= (d.portalXMax ?? d.xMax) + 10 &&
          Math.abs(centerY - d.y) < 40 &&
          zMin <= d.zMin + 20,
      );
      if (isDoorOpening) continue;

      candidates.push({
        uDir,
        nDir,
        uCenter: (uMin + uMax) / 2,
        spanW,
        zMin,
        zMax,
        spanH,
        centerX,
        centerY,
        centerZ,
      });
    }
  }

  // Дедуплицируем парные вырезы на внутренней и наружной гранях одной и той же стены
  const placed = [];
  for (const w of candidates) {
    const duplicate = placed.find(
      (p) =>
        Math.hypot(p.centerX - w.centerX, p.centerY - w.centerY) < 42 &&
        Math.abs(p.centerZ - w.centerZ) < 16 &&
        Math.abs(p.spanW - w.spanW) < 16 &&
        Math.abs(p.spanH - w.spanH) < 16,
    );
    if (duplicate) {
      // Ставим окно по центру толщины стены между наружным и внутренним вырезами
      duplicate.centerX = (duplicate.centerX + w.centerX) / 2;
      duplicate.centerY = (duplicate.centerY + w.centerY) / 2;
      duplicate.wasPaired = true;
      continue;
    }
    placed.push({ ...w, wasPaired: false });
  }

  for (const w of placed) {
    const partName = w.centerZ >= spec.floorSplitZInches ? 'этаж_2' : 'этаж_1';
    const frameBucket = ensureBucket(partsMap, partName, '__window_frame');
    const glassBucket = ensureBucket(partsMap, partName, '__window_glass');

    const origin = [w.centerX, w.centerY, 0];
    const halfW = w.spanW / 2;
    const frameThick = Math.min(Math.max(w.spanW * 0.055, 1.8), 6.5);
    const nMin = w.wasPaired ? -4.5 : -5.0;
    const nMax = w.wasPaired ? 4.5 : 0.0;
    const nMid = (nMin + nMax) / 2;
    const nInnerMin = w.wasPaired ? -3.0 : -4.2;
    const nInnerMax = w.wasPaired ? 3.0 : -0.8;

    // Наружная коробка (лево, право, верх, низ) — строго внутри габарита стены
    pushOrientedBox(frameBucket, origin, w.uDir, w.nDir, -halfW, -halfW + frameThick, w.zMin, w.zMax, nMin, nMax, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, w.uDir, w.nDir, halfW - frameThick, halfW, w.zMin, w.zMax, nMin, nMax, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, w.uDir, w.nDir, -halfW + frameThick, halfW - frameThick, w.zMax - frameThick, w.zMax, nMin, nMax, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, w.uDir, w.nDir, -halfW + frameThick, halfW - frameThick, w.zMin, w.zMin + frameThick, nMin, nMax, cx, cy, minZ, scaleToMeters);

    // Переплёт (вертикальный импост + верхняя фрамуга)
    const mullion = frameThick * 0.65;
    if (w.spanW >= 34) {
      pushOrientedBox(frameBucket, origin, w.uDir, w.nDir, -mullion / 2, mullion / 2, w.zMin + frameThick, w.zMax - frameThick, nInnerMin, nInnerMax, cx, cy, minZ, scaleToMeters);
    }
    if (w.spanH >= 70) {
      const transomZ = w.zMin + w.spanH * 0.68;
      pushOrientedBox(frameBucket, origin, w.uDir, w.nDir, -halfW + frameThick, halfW - frameThick, transomZ - mullion / 2, transomZ + mullion / 2, nInnerMin, nInnerMax, cx, cy, minZ, scaleToMeters);
    }

    // Оконное стекло внутри рамы
    pushOrientedBox(glassBucket, origin, w.uDir, w.nDir, -halfW + frameThick * 0.5, halfW - frameThick * 0.5, w.zMin + frameThick * 0.5, w.zMax - frameThick * 0.5, nMid - 0.8, nMid + 0.8, cx, cy, minZ, scaleToMeters);
  }

  // Дополнительные передние окна (например, недостающие окна 1-го этажа № 3598)
  for (const ew of spec.extraFrontWindows ?? []) {
    const spanW = ew.xMax - ew.xMin;
    const spanH = ew.zMax - ew.zMin;
    const midX = (ew.xMin + ew.xMax) / 2;
    const midZ = (ew.zMin + ew.zMax) / 2;
    const partName = midZ >= spec.floorSplitZInches ? 'этаж_2' : 'этаж_1';
    const frameBucket = ensureBucket(partsMap, partName, '__window_frame');
    const glassBucket = ensureBucket(partsMap, partName, '__window_glass');

    const origin = [midX, ew.y, 0];
    const uDir = [1, 0, 0];
    const nDir = [0, -1, 0];
    const halfW = spanW / 2;
    const frameThick = Math.min(Math.max(spanW * 0.055, 2.2), 6.5);

    pushOrientedBox(frameBucket, origin, uDir, nDir, -halfW, -halfW + frameThick, ew.zMin, ew.zMax, -4, 3, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, uDir, nDir, halfW - frameThick, halfW, ew.zMin, ew.zMax, -4, 3, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, uDir, nDir, -halfW + frameThick, halfW - frameThick, ew.zMax - frameThick, ew.zMax, -4, 3, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, uDir, nDir, -halfW + frameThick, halfW - frameThick, ew.zMin, ew.zMin + frameThick, -4, 3, cx, cy, minZ, scaleToMeters);

    const mullion = frameThick * 0.65;
    pushOrientedBox(frameBucket, origin, uDir, nDir, -mullion / 2, mullion / 2, ew.zMin + frameThick, ew.zMax - frameThick, -3, 2.5, cx, cy, minZ, scaleToMeters);
    const transomZ = ew.zMin + spanH * 0.68;
    pushOrientedBox(frameBucket, origin, uDir, nDir, -halfW + frameThick, halfW - frameThick, transomZ - mullion / 2, transomZ + mullion / 2, -3, 2.5, cx, cy, minZ, scaleToMeters);

    pushOrientedBox(glassBucket, origin, uDir, nDir, -halfW + frameThick * 0.5, halfW - frameThick * 0.5, ew.zMin + frameThick * 0.5, ew.zMax - frameThick * 0.5, -1, 1.4, cx, cy, minZ, scaleToMeters);
  }

  return placed.length + (spec.extraFrontWindows?.length ?? 0);
}

function addEntranceDoors(spec, partsMap, cx, cy, minZ, scaleToMeters) {
  const doors = spec.doors ?? [];
  for (const d of doors) {
    const partName = 'этаж_1';
    const brickBucket = ensureBucket(partsMap, partName, BRICK_MATERIAL_NAME);
    const frameBucket = ensureBucket(partsMap, partName, '__door_frame');
    const woodBucket = ensureBucket(partsMap, partName, '__door_wood');
    const glassBucket = ensureBucket(partsMap, partName, '__window_glass');
    const metalBucket = ensureBucket(partsMap, partName, '__door_metal');

    const w = d.xMax - d.xMin;
    const h = d.zMax - d.zMin;
    const midX = (d.xMin + d.xMax) / 2;
    const origin = [midX, d.y, 0];
    const uDir = [1, 0, 0];
    const nDir = [0, d.ny, 0];

    // Заделываем зазоры большого входного портала кирпичом (слева, справа и сверху над дверью)
    const pXMin = d.portalXMin ?? d.xMin;
    const pXMax = d.portalXMax ?? d.xMax;
    const pZMin = d.portalZMin ?? d.zMin;
    const pZMax = d.portalZMax ?? d.zMax;

    if (d.xMin > pXMin + 1) {
      pushOrientedBox(brickBucket, [0, d.y, 0], uDir, nDir, pXMin, d.xMin + 1, pZMin, pZMax, -5, 2, cx, cy, minZ, scaleToMeters);
    }
    if (pXMax > d.xMax + 1) {
      pushOrientedBox(brickBucket, [0, d.y, 0], uDir, nDir, d.xMax - 1, pXMax, pZMin, pZMax, -5, 2, cx, cy, minZ, scaleToMeters);
    }
    if (pZMax > d.zMax + 1) {
      pushOrientedBox(brickBucket, [0, d.y, 0], uDir, nDir, d.xMin, d.xMax, d.zMax - 1, pZMax, -5, 2, cx, cy, minZ, scaleToMeters);
    }

    const halfW = w / 2;
    const frameT = Math.min(Math.max(w * 0.08, 3.5), 11);
    const depth = 5;

    // Дверная коробка и наличник
    pushOrientedBox(frameBucket, origin, uDir, nDir, -halfW, -halfW + frameT, d.zMin, d.zMax, -depth, depth, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, uDir, nDir, halfW - frameT, halfW, d.zMin, d.zMax, -depth, depth, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(frameBucket, origin, uDir, nDir, -halfW + frameT, halfW - frameT, d.zMax - frameT, d.zMax, -depth, depth, cx, cy, minZ, scaleToMeters);

    // Верхняя стеклянная фрамуга (верхние 22% проёма)
    const transomZ = d.zMin + h * 0.76;
    pushOrientedBox(frameBucket, origin, uDir, nDir, -halfW + frameT, halfW - frameT, transomZ - frameT * 0.45, transomZ + frameT * 0.45, -depth * 0.85, depth * 0.85, cx, cy, minZ, scaleToMeters);
    pushOrientedBox(glassBucket, origin, uDir, nDir, -halfW + frameT, halfW - frameT, transomZ + frameT * 0.45, d.zMax - frameT, -1.2, 1.2, cx, cy, minZ, scaleToMeters);

    // Основное деревянное полотно двери
    pushOrientedBox(woodBucket, origin, uDir, nDir, -halfW + frameT, halfW - frameT, d.zMin, transomZ - frameT * 0.45, -2.5, 2.5, cx, cy, minZ, scaleToMeters);

    // Вертикальная планка двустворчатой двери и дверные ручки
    if (d.doubleLeaf) {
      pushOrientedBox(frameBucket, origin, uDir, nDir, -frameT * 0.35, frameT * 0.35, d.zMin, transomZ - frameT * 0.45, -3.5, 3.5, cx, cy, minZ, scaleToMeters);
      const handleZ = d.zMin + (transomZ - d.zMin) * 0.46;
      const handleH = Math.max(h * 0.08, 8);
      pushOrientedBox(metalBucket, origin, uDir, nDir, -frameT * 1.1, -frameT * 0.65, handleZ - handleH / 2, handleZ + handleH / 2, 2.5, 5.2, cx, cy, minZ, scaleToMeters);
      pushOrientedBox(metalBucket, origin, uDir, nDir, frameT * 0.65, frameT * 1.1, handleZ - handleH / 2, handleZ + handleH / 2, 2.5, 5.2, cx, cy, minZ, scaleToMeters);
    }
  }

  // Наружная лесенка перед крыльцом (например, № 2446)
  for (const st of spec.stairs ?? []) {
    const stoneBucket = ensureBucket(partsMap, 'этаж_1', '__default_horizontal');
    const depthTotal = st.yBack - st.yFront;
    const stepDepth = depthTotal / st.steps;
    const stepRise = (st.zTop - st.zBottom) / st.steps;
    const midX = (st.xMin + st.xMax) / 2;
    const halfW = (st.xMax - st.xMin) / 2;
    const origin = [midX, 0, 0];
    const uDir = [1, 0, 0];
    const nDir = [0, 1, 0];
    for (let s = 0; s < st.steps; s += 1) {
      const y0 = st.yFront + s * stepDepth;
      const y1 = st.yBack;
      const z0 = st.zBottom + s * stepRise;
      const z1 = st.zBottom + (s + 1) * stepRise;
      pushOrientedBox(stoneBucket, origin, uDir, nDir, -halfW, halfW, z0, z1, y0, y1, cx, cy, minZ, scaleToMeters);
    }
  }

  return doors.length;
}

// ---------- Сборщик бинарного GLB (glTF 2.0) ----------

function pad4(length) {
  return (4 - (length % 4)) % 4;
}

function buildGlb({ partsMap, zipMaterials, spec }) {
  const binChunks = [];
  let binByteOffset = 0;

  const appendBin = (uint8) => {
    const offset = binByteOffset;
    binChunks.push(uint8);
    binByteOffset += uint8.byteLength;
    const pad = pad4(uint8.byteLength);
    if (pad > 0) {
      binChunks.push(new Uint8Array(pad));
      binByteOffset += pad;
    }
    return offset;
  };

  const bufferViews = [];
  const accessors = [];
  const images = [];
  const textures = [];
  const materials = [];
  const materialIndexByKey = new Map();

  const ensureMaterial = (key) => {
    if (materialIndexByKey.has(key)) {
      return materialIndexByKey.get(key);
    }

    const idx = materials.length;
    materialIndexByKey.set(key, idx);

    if (zipMaterials.has(key)) {
      const m = zipMaterials.get(key);
      if (m.textureBytes && m.textureMime) {
        const bvIdx = bufferViews.length;
        const offset = appendBin(m.textureBytes);
        bufferViews.push({
          buffer: 0,
          byteOffset: offset,
          byteLength: m.textureBytes.byteLength,
        });

        const imgIdx = images.length;
        images.push({
          bufferView: bvIdx,
          mimeType: m.textureMime,
          name: m.name,
        });

        const texIdx = textures.length;
        textures.push({ sampler: 0, source: imgIdx });

        materials.push({
          name: m.name,
          doubleSided: true,
          pbrMetallicRoughness: {
            baseColorFactor: [1, 1, 1, 1],
            baseColorTexture: { index: texIdx },
            metallicFactor: 0.0,
            roughnessFactor: 0.88,
          },
        });
      } else {
        materials.push({
          name: m.name,
          doubleSided: true,
          pbrMetallicRoughness: {
            baseColorFactor: m.baseColor,
            metallicFactor: 0.0,
            roughnessFactor: 0.85,
          },
        });
      }
      return idx;
    }

    const customMaterials = {
      __default_vertical: { baseColorFactor: [0.85, 0.8, 0.71, 1], metallicFactor: 0, roughnessFactor: 0.88 },
      __default_horizontal: { baseColorFactor: [0.76, 0.73, 0.68, 1], metallicFactor: 0, roughnessFactor: 0.9 },
      __default_sloped: { baseColorFactor: [0.69, 0.41, 0.33, 1], metallicFactor: 0, roughnessFactor: 0.75 },
      __window_frame: { baseColorFactor: [0.92, 0.89, 0.83, 1], metallicFactor: 0, roughnessFactor: 0.72 },
      __window_glass: { baseColorFactor: [0.46, 0.59, 0.69, 1], metallicFactor: 0.18, roughnessFactor: 0.18 },
      __door_frame: { baseColorFactor: [0.29, 0.2, 0.13, 1], metallicFactor: 0, roughnessFactor: 0.75 },
      __door_wood: { baseColorFactor: [0.43, 0.27, 0.17, 1], metallicFactor: 0, roughnessFactor: 0.7 },
      __door_metal: { baseColorFactor: [0.75, 0.64, 0.38, 1], metallicFactor: 0.65, roughnessFactor: 0.35 },
    };

    const preset = customMaterials[key] ?? {
      baseColorFactor: [0.82, 0.77, 0.68, 1],
      metallicFactor: 0,
      roughnessFactor: 0.88,
    };

    materials.push({
      name: key,
      doubleSided: true,
      pbrMetallicRoughness: preset,
    });
    return idx;
  };

  const meshes = [];
  const childNodeIndices = [];
  const nodes = [
    {
      name: `hospital_${spec.id}`,
      children: childNodeIndices,
    },
  ];

  let totalVertices = 0;
  let totalTriangles = 0;
  const globalMin = [Infinity, Infinity, Infinity];
  const globalMax = [-Infinity, -Infinity, -Infinity];

  for (const [partName, bucketByMat] of partsMap.entries()) {
    const primitives = [];

    for (const [matKey, geom] of bucketByMat.entries()) {
      if (geom.indices.length === 0) continue;

      const matIndex = ensureMaterial(matKey);
      const posArr = new Float32Array(geom.positions);
      const normArr = new Float32Array(geom.normals);
      const uvArr = new Float32Array(geom.uvs);

      const useUint32 = geom.vertexCount > 65535;
      const idxArr = useUint32 ? new Uint32Array(geom.indices) : new Uint16Array(geom.indices);

      const minPos = [Infinity, Infinity, Infinity];
      const maxPos = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < posArr.length; i += 3) {
        for (let k = 0; k < 3; k += 1) {
          const val = posArr[i + k];
          if (val < minPos[k]) minPos[k] = val;
          if (val > maxPos[k]) maxPos[k] = val;
          if (val < globalMin[k]) globalMin[k] = val;
          if (val > globalMax[k]) globalMax[k] = val;
        }
      }

      const posOff = appendBin(new Uint8Array(posArr.buffer));
      const posBv = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset: posOff,
        byteLength: posArr.byteLength,
        target: 34962,
      });
      const posAcc = accessors.length;
      accessors.push({
        bufferView: posBv,
        componentType: 5126,
        count: geom.vertexCount,
        type: 'VEC3',
        min: minPos,
        max: maxPos,
      });

      const normOff = appendBin(new Uint8Array(normArr.buffer));
      const normBv = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset: normOff,
        byteLength: normArr.byteLength,
        target: 34962,
      });
      const normAcc = accessors.length;
      accessors.push({
        bufferView: normBv,
        componentType: 5126,
        count: geom.vertexCount,
        type: 'VEC3',
      });

      const uvOff = appendBin(new Uint8Array(uvArr.buffer));
      const uvBv = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset: uvOff,
        byteLength: uvArr.byteLength,
        target: 34962,
      });
      const uvAcc = accessors.length;
      accessors.push({
        bufferView: uvBv,
        componentType: 5126,
        count: geom.vertexCount,
        type: 'VEC2',
      });

      const idxOff = appendBin(new Uint8Array(idxArr.buffer));
      const idxBv = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset: idxOff,
        byteLength: idxArr.byteLength,
        target: 34963,
      });
      const idxAcc = accessors.length;
      accessors.push({
        bufferView: idxBv,
        componentType: useUint32 ? 5125 : 5123,
        count: idxArr.length,
        type: 'SCALAR',
      });

      primitives.push({
        attributes: {
          POSITION: posAcc,
          NORMAL: normAcc,
          TEXCOORD_0: uvAcc,
        },
        indices: idxAcc,
        material: matIndex,
      });

      totalVertices += geom.vertexCount;
      totalTriangles += idxArr.length / 3;
    }

    if (primitives.length > 0) {
      const meshIndex = meshes.length;
      meshes.push({ name: partName, primitives });
      const nodeIndex = nodes.length;
      nodes.push({ name: partName, mesh: meshIndex });
      childNodeIndices.push(nodeIndex);
    }
  }

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'kostanay-hospitals-skp-to-glb',
    },
    scene: 0,
    scenes: [{ name: `hospital_${spec.id}`, nodes: [0] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binByteOffset }],
  };

  if (textures.length > 0) {
    gltfJson.samplers = [
      {
        magFilter: 9729,
        minFilter: 9987,
        wrapS: 10497,
        wrapT: 10497,
      },
    ];
    gltfJson.images = images;
    gltfJson.textures = textures;
  }

  const jsonBytesRaw = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = pad4(jsonBytesRaw.byteLength);
  const jsonChunkLen = jsonBytesRaw.byteLength + jsonPad;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + binByteOffset;

  const glb = Buffer.alloc(totalLen);
  let cursor = 0;

  glb.writeUInt32LE(0x46546c67, cursor);
  cursor += 4;
  glb.writeUInt32LE(2, cursor);
  cursor += 4;
  glb.writeUInt32LE(totalLen, cursor);
  cursor += 4;

  glb.writeUInt32LE(jsonChunkLen, cursor);
  cursor += 4;
  glb.writeUInt32LE(0x4e4f534a, cursor);
  cursor += 4;
  jsonBytesRaw.copy(glb, cursor);
  cursor += jsonBytesRaw.byteLength;
  for (let i = 0; i < jsonPad; i += 1) {
    glb[cursor++] = 0x20;
  }

  glb.writeUInt32LE(binByteOffset, cursor);
  cursor += 4;
  glb.writeUInt32LE(0x004e4942, cursor);
  cursor += 4;
  for (const chunk of binChunks) {
    Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).copy(glb, cursor);
    cursor += chunk.byteLength;
  }

  const sizeX = globalMax[0] - globalMin[0];
  const sizeY = globalMax[1] - globalMin[1];
  const sizeZ = globalMax[2] - globalMin[2];

  return {
    glb,
    stats: {
      vertices: totalVertices,
      triangles: totalTriangles,
      parts: childNodeIndices.map((idx) => nodes[idx].name),
      materials: materials.map((m) => m.name),
      bboxMeters: {
        min: globalMin.map((v) => Number(v.toFixed(3))),
        max: globalMax.map((v) => Number(v.toFixed(3))),
        size: [
          Number(sizeX.toFixed(3)),
          Number(sizeY.toFixed(3)),
          Number(sizeZ.toFixed(3)),
        ],
        lengthM: Number(Math.max(sizeX, sizeZ).toFixed(2)),
        widthM: Number(Math.min(sizeX, sizeZ).toFixed(2)),
        heightM: Number(sizeY.toFixed(2)),
      },
    },
  };
}

async function loadSharedBrickMaterial() {
  const refPath = path.join(ROOT, 'source', 'original', 'госпиталь_2445.skp');
  const raw = await fs.readFile(refPath);
  const zip = await JSZip.loadAsync(raw);
  const mats = await parseZipMaterials(zip, [BRICK_MATERIAL_NAME]);
  const brick = mats.get(BRICK_MATERIAL_NAME);
  if (!brick) {
    throw new Error('Не найден эталонный кирпичный материал [Brick Antique 01].');
  }
  return brick;
}

async function convertOne(spec, sharedBrickMaterial) {
  const skpPath = path.join(ROOT, 'source', 'original', spec.skpFile);
  const outDir = path.join(ROOT, 'public', 'models');
  const outPath = path.join(outDir, spec.glbFile);

  const rawSkp = await fs.readFile(skpPath);
  const zip = await JSZip.loadAsync(rawSkp);
  const modelDat = await zip.file('model.dat')?.async('nodebuffer');
  if (!modelDat) {
    throw new Error(`В файле ${spec.skpFile} отсутствует model.dat`);
  }

  const tree = buildTree(modelDat, 0, modelDat.length);
  if (!tree?.[0]) {
    throw new Error(`Не удалось разобрать TLV-дерево в ${spec.skpFile}`);
  }
  const root = tree[0];
  const matIdToName = parseMaterialTable(modelDat, root);
  const { faces } = readModelGeometry(modelDat, root, matIdToName);

  const usedMatNames = faces.map((f) => f.materialName).filter(Boolean);
  const zipMaterials = await parseZipMaterials(zip, usedMatNames);
  if (!zipMaterials.has(BRICK_MATERIAL_NAME)) {
    zipMaterials.set(BRICK_MATERIAL_NAME, sharedBrickMaterial);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const f of faces) {
    for (const lp of f.loops) {
      for (const [x, y, z] of lp) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const scaleToMeters = INCH_TO_METER * spec.scaleK;

  const partsMap = new Map();
  for (const face of faces) {
    const partName = classifyFacePart(face, spec);
    const matKey = resolveBrickMaterialKey(face);
    const matInfo = zipMaterials.get(matKey) ?? null;
    const tri = triangulateFace(face, matInfo, cx, cy, minZ, scaleToMeters);
    if (!tri) continue;

    const target = ensureBucket(partsMap, partName, matKey);
    const baseVertex = target.vertexCount;
    target.positions.push(...tri.positions);
    target.normals.push(...tri.normals);
    target.uvs.push(...tri.uvs);
    for (const idx of tri.indices) {
      target.indices.push(baseVertex + idx);
    }
    target.vertexCount += tri.positions.length / 3;
  }

  const windowCount = addWindowsFromHoles(faces, spec, partsMap, cx, cy, minZ, scaleToMeters);
  const doorCount = addEntranceDoors(spec, partsMap, cx, cy, minZ, scaleToMeters);

  const { glb, stats } = buildGlb({ partsMap, zipMaterials, spec });
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(outPath, glb);

  const rawFaceMeters = [
    (maxX - minX) * INCH_TO_METER,
    (maxY - minY) * INCH_TO_METER,
    (maxZ - minZ) * INCH_TO_METER,
  ];
  const expectedLength = Number((Math.max(rawFaceMeters[0], rawFaceMeters[1]) * spec.scaleK).toFixed(2));
  const expectedWidth = Number((Math.min(rawFaceMeters[0], rawFaceMeters[1]) * spec.scaleK).toFixed(2));
  const expectedHeight = Number((rawFaceMeters[2] * spec.scaleK).toFixed(2));

  console.log(
    `[GLB ${spec.id}] ${spec.glbFile} (${(glb.byteLength / 1024).toFixed(1)} KB): ` +
      `${stats.vertices} verts / ${stats.triangles} tris | windows=${windowCount} doors=${doorCount} | ` +
      `size=${stats.bboxMeters.lengthM}x${stats.bboxMeters.widthM}x${stats.bboxMeters.heightM} m ` +
      `(expected ~${expectedLength}x${expectedWidth}x${expectedHeight} m) | parts=[${stats.parts.join(', ')}]`,
  );

  return {
    id: spec.id,
    modelUrl: `models/${spec.glbFile}`,
    bytes: glb.byteLength,
    scaleK: spec.scaleK,
    scaleBasis: spec.scaleBasis,
    originalAsDrawnM: {
      length: Number(Math.max(rawFaceMeters[0], rawFaceMeters[1]).toFixed(2)),
      width: Number(Math.min(rawFaceMeters[0], rawFaceMeters[1]).toFixed(2)),
      height: Number(rawFaceMeters[2].toFixed(2)),
    },
    scaledM: {
      length: stats.bboxMeters.lengthM,
      width: stats.bboxMeters.widthM,
      height: stats.bboxMeters.heightM,
    },
    expectedScaledM: {
      length: expectedLength,
      width: expectedWidth,
      height: expectedHeight,
    },
    azimuthDeg: spec.azimuthDeg,
    azimuthSource: spec.azimuthSource,
    orientationConfirmedByPhoto: spec.orientationConfirmedByPhoto,
    vertices: stats.vertices,
    triangles: stats.triangles,
    windowCount,
    doorCount,
    parts: stats.parts,
    materials: stats.materials,
  };
}

async function main() {
  const sharedBrick = await loadSharedBrickMaterial();
  const measurements = JSON.parse(
    await fs.readFile(path.join(ROOT, 'analysis', 'models_measurements.json'), 'utf8'),
  );
  const manifestModels = {};

  for (const spec of MODEL_SPECS) {
    const info = await convertOne(spec, sharedBrick);
    info.tzTargetM = measurements.models[spec.id].tz_target_m;
    manifestModels[spec.id] = info;
  }

  const manifestPath = path.join(ROOT, 'src', 'models', 'manifest.json');
  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  await fs.writeFile(
    manifestPath,
    `${JSON.stringify(
      {
        coordinateSystem: 'glTF 2.0 (Y-up, 1 unit = 1 meter, front -Y_skp -> +Z_gltf, base Y=0)',
        originalsPreserved: true,
        models: manifestModels,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log('Saved model manifest to src/models/manifest.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
