import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { allHospitals, mappedHospitals, outsideMapHospitals } from '../src/data/hospitals';
import manifest from '../src/models/manifest.json';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function parseGlbHeaderAndJson(buf: Buffer) {
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonChunkType = buf.readUInt32LE(16);
  const jsonStr = buf.subarray(20, 20 + jsonChunkLen).toString('utf8').trim();
  const gltf = JSON.parse(jsonStr);

  const binHeaderOffset = 20 + jsonChunkLen;
  const binChunkLen = buf.readUInt32LE(binHeaderOffset);
  const binChunkType = buf.readUInt32LE(binHeaderOffset + 4);

  return { magic, version, totalLength, jsonChunkType, binChunkType, binChunkLen, gltf };
}

describe('3D-модели GLB и манифест (этап 3)', () => {
  it('подключает валидные GLB-файлы ко всем четырём госпиталям на карте и не подключает к № 1864', async () => {
    for (const h of mappedHospitals) {
      expect(h.model.status).toBe('ready');
      expect(h.model.path).toBe(`models/hospital-${h.id}.glb`);
      const fullPath = path.join(ROOT, 'public', h.model.path!);
      const stat = await fs.stat(fullPath);
      expect(stat.size).toBeGreaterThan(10000);
    }

    for (const h of outsideMapHospitals) {
      expect(h.model.status).toBe('none');
      expect(h.model.path).toBeNull();
    }

    expect(allHospitals.find((h) => h.id === '3597')?.model.modelBuildingAddress).toContain(
      'Амангельды, 134',
    );
  });

  it('каждый GLB имеет корректный бинарный заголовок glTF 2.0, габариты в метрах и очищен от «Ty»', async () => {
    const modelsRecord = manifest.models as Record<
      string,
      {
        modelUrl: string;
        scaleK: number;
        expectedScaledM: { length: number; width: number; height: number };
        scaledM: { length: number; width: number; height: number };
        parts: string[];
      }
    >;

    for (const info of Object.values(modelsRecord)) {
      const buf = await fs.readFile(path.join(ROOT, 'public', info.modelUrl));
      const parsed = parseGlbHeaderAndJson(buf);

      expect(parsed.magic).toBe(0x46546c67); // 'glTF'
      expect(parsed.version).toBe(2);
      expect(parsed.totalLength).toBe(buf.byteLength);
      expect(parsed.jsonChunkType).toBe(0x4e4f534a); // 'JSON'
      expect(parsed.binChunkType).toBe(0x004e4942); // 'BIN\0'
      expect(parsed.gltf.asset.version).toBe('2.0');

      const nodeNames = (parsed.gltf.nodes as Array<{ name?: string }>).map((n) => n.name ?? '');
      expect(nodeNames.some((n) => n.includes('Ty'))).toBe(false);
      for (const expectedPart of info.parts) {
        expect(nodeNames).toContain(expectedPart);
      }

      // Проверяем габариты по min/max POSITION-аксессоров в бинарнике GLB
      const posAccessors = (
        parsed.gltf.accessors as Array<{ type: string; min?: number[]; max?: number[] }>
      ).filter((a) => a.type === 'VEC3' && Array.isArray(a.min) && Array.isArray(a.max));
      expect(posAccessors.length).toBeGreaterThan(0);

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const acc of posAccessors) {
        minX = Math.min(minX, acc.min![0]);
        maxX = Math.max(maxX, acc.max![0]);
        minY = Math.min(minY, acc.min![1]);
        maxY = Math.max(maxY, acc.max![1]);
        minZ = Math.min(minZ, acc.min![2]);
        maxZ = Math.max(maxZ, acc.max![2]);
      }

      const lenM = Math.max(maxX - minX, maxZ - minZ);
      const widM = Math.min(maxX - minX, maxZ - minZ);
      const hgtM = maxY - minY;

      expect(minY).toBeCloseTo(0, 3);
      expect(lenM).toBeCloseTo(info.expectedScaledM.length, 1);
      expect(widM).toBeCloseTo(info.expectedScaledM.width, 1);
      expect(hgtM).toBeCloseTo(info.expectedScaledM.height, 1);
      expect(info.scaledM.length).toBeCloseTo(lenM, 1);

      // Для всех четырёх моделей убеждаемся, что упакованы текстуры, кирпич, окна и двери
      expect((parsed.gltf.images as unknown[])?.length ?? 0).toBeGreaterThan(0);
      const matNames = (parsed.gltf.materials as Array<{ name?: string }>).map(
        (m) => m.name ?? '',
      );
      expect(matNames).toContain('[Brick Antique 01]');
      expect(matNames).toContain('__window_frame');
      expect(matNames).toContain('__window_glass');
      expect(matNames).toContain('__door_wood');
    }
  });
});
