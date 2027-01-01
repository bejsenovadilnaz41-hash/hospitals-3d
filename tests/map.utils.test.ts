import { describe, expect, it } from 'vitest';
import { mappedHospitals } from '../src/data/hospitals';
import { formatCoordinates, formatFieldValue, UNKNOWN_VALUE_LABEL } from '../src/utils/format';
import { computeHospitalsBounds } from '../src/utils/mapBounds';

describe('Утилиты карты и форматирования', () => {
  it('вычисляет корректный охват границ для четырёх отметок в Костанае', () => {
    const bounds = computeHospitalsBounds(mappedHospitals);
    expect(bounds).not.toBeNull();
    expect(bounds!.sw[0]).toBeCloseTo(63.6291783, 7);
    expect(bounds!.sw[1]).toBeCloseTo(53.2126174, 7);
    expect(bounds!.ne[0]).toBeCloseTo(63.6489936, 7);
    expect(bounds!.ne[1]).toBeCloseTo(53.2224622, 7);
  });

  it('возвращает «Информация уточняется» для пустых значений', () => {
    expect(formatFieldValue('')).toBe(UNKNOWN_VALUE_LABEL);
    expect(formatFieldValue('   ')).toBe(UNKNOWN_VALUE_LABEL);
    expect(formatFieldValue(null)).toBe(UNKNOWN_VALUE_LABEL);
    expect(formatFieldValue('200')).toBe('200');
  });

  it('корректно форматирует координаты и отсутствие координат для № 1864', () => {
    expect(formatCoordinates(null)).toContain('не наносится');
    expect(formatCoordinates([63.6291783, 53.2187562])).toContain('53.2187562° с. ш., 63.6291783° в. д.');
  });
});
