export const UNKNOWN_VALUE_LABEL = 'Информация уточняется';

export function formatFieldValue(value: string | null | undefined): string {
  if (!value) return UNKNOWN_VALUE_LABEL;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : UNKNOWN_VALUE_LABEL;
}

export function formatCoordinates(coords: [number, number] | null): string {
  if (!coords) return 'На карту г. Костаная не наносится';
  const [lng, lat] = coords;
  return `${lat.toFixed(7)}° с. ш., ${lng.toFixed(7)}° в. д. (в формате карты: [${lng}, ${lat}])`;
}
