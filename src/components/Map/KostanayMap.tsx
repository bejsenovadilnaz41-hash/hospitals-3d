import { useEffect, useRef, useState } from 'react';
import maplibregl, { type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { HospitalRecord } from '../../data/hospitals/types';
import {
  computeHospitalsBounds,
  KOSTANAY_FALLBACK_CENTER,
  KOSTANAY_FALLBACK_ZOOM,
} from '../../utils/mapBounds';
import { MapLegend } from './MapLegend';
import './Map.css';

interface KostanayMapProps {
  hospitals: HospitalRecord[];
  selectedHospitalId: string | null;
  selectedHospital: HospitalRecord | null;
  isDetailsOpen: boolean;
  focusRequestId: number;
  onSelectHospital: (id: string) => void;
  onRestoreDetails: () => void;
}

const OSM_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-base',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

export function KostanayMap({
  hospitals,
  selectedHospitalId,
  selectedHospital,
  isDetailsOpen,
  focusRequestId,
  onSelectHospital,
  onRestoreDetails,
}: KostanayMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, { marker: maplibregl.Marker; button: HTMLButtonElement }>>(
    new Map(),
  );
  const onSelectRef = useRef(onSelectHospital);
  onSelectRef.current = onSelectHospital;

  const [mapError, setMapError] = useState<string | null>(null);
  const [tileWarning, setTileWarning] = useState<boolean>(false);
  const [zoomDisplay, setZoomDisplay] = useState<number>(KOSTANAY_FALLBACK_ZOOM);

  const fitInitialView = (map: maplibregl.Map, animate = true) => {
    const bounds = computeHospitalsBounds(hospitals);
    if (bounds) {
      const containerWidth = containerRef.current?.clientWidth ?? 1000;
      const isCompact = containerWidth < 680;
      map.fitBounds([bounds.sw, bounds.ne], {
        padding: isCompact
          ? { top: 76, bottom: 112, left: 48, right: 48 }
          : { top: 96, bottom: 164, left: 88, right: 88 },
        maxZoom: 15,
        duration: animate ? 550 : 0,
      });
    } else {
      map.flyTo({
        center: KOSTANAY_FALLBACK_CENTER,
        zoom: KOSTANAY_FALLBACK_ZOOM,
        duration: animate ? 550 : 0,
      });
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: OSM_STYLE,
        center: KOSTANAY_FALLBACK_CENTER,
        zoom: KOSTANAY_FALLBACK_ZOOM,
        minZoom: 5,
        maxZoom: 19,
        attributionControl: false,
      });
    } catch (err) {
      setMapError(
        err instanceof Error
          ? `Не удалось инициализировать карту WebGL: ${err.message}`
          : 'Не удалось инициализировать карту WebGL.',
      );
      return;
    }

    mapRef.current = map;

    map.addControl(
      new maplibregl.AttributionControl({
        compact: false,
      }),
      'bottom-right',
    );

    map.addControl(
      new maplibregl.ScaleControl({
        maxWidth: 120,
        unit: 'metric',
      }),
      'bottom-right',
    );

    map.on('load', () => {
      fitInitialView(map, false);
      setZoomDisplay(Number(map.getZoom().toFixed(1)));
    });

    map.on('zoomend', () => {
      setZoomDisplay(Number(map.getZoom().toFixed(1)));
    });

    map.on('error', (event: unknown) => {
      if (
        typeof event === 'object' &&
        event !== null &&
        'sourceId' in event &&
        (event as { sourceId?: string }).sourceId === 'osm'
      ) {
        setTileWarning(true);
      }
    });

    const markers = new Map<string, { marker: maplibregl.Marker; button: HTMLButtonElement }>();

    for (const hospital of hospitals) {
      if (!hospital.mapMarker || !hospital.coordinates) continue;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hospital-marker';
      if (hospital.multiBuildingCount > 1) {
        button.classList.add('hospital-marker--multi');
      }
      button.setAttribute('data-hospital-id', hospital.id);
      button.setAttribute(
        'aria-label',
        `${hospital.name}${hospital.multiBuildingCount > 1 ? ` (${hospital.multiBuildingCount} здания)` : ''}`,
      );

      const dot = document.createElement('span');
      dot.className = 'hospital-marker__dot';

      const label = document.createElement('span');
      label.className = 'hospital-marker__label';
      label.textContent = `№ ${hospital.number}`;

      button.appendChild(dot);
      button.appendChild(label);

      if (hospital.multiBuildingCount > 1) {
        const badge = document.createElement('span');
        badge.className = 'hospital-marker__badge';
        badge.textContent = `${hospital.multiBuildingCount} зд.`;
        button.appendChild(badge);
      }

      button.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectRef.current(hospital.id);
      });

      const marker = new maplibregl.Marker({
        element: button,
        anchor: 'bottom',
      })
        .setLngLat(hospital.coordinates)
        .addTo(map);

      markers.set(hospital.id, { marker, button });
    }

    markersRef.current = markers;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      resizeObserver?.disconnect();
      for (const item of markers.values()) {
        item.marker.remove();
      }
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [hospitals]);

  // Обновляем визуальное выделение выбранного маркера
  useEffect(() => {
    for (const [id, entry] of markersRef.current.entries()) {
      const isActive = id === selectedHospitalId;
      entry.button.classList.toggle('hospital-marker--active', isActive);
      entry.button.setAttribute('aria-pressed', String(isActive));
      entry.marker.getElement().style.zIndex = isActive ? '10' : '1';
    }
  }, [selectedHospitalId]);

  // Перелёт к выбранному госпиталю по клику на маркер, из списка или кнопке "Показать на карте"
  useEffect(() => {
    if (!selectedHospitalId || !mapRef.current) return;
    const target = hospitals.find((h) => h.id === selectedHospitalId);
    if (!target || !target.mapMarker || !target.coordinates) return;

    const map = mapRef.current;
    map.flyTo({
      center: target.coordinates,
      zoom: Math.max(map.getZoom(), 15.6),
      duration: 600,
    });
  }, [selectedHospitalId, focusRequestId, hospitals]);

  const handleZoomIn = () => {
    mapRef.current?.zoomIn({ duration: 250 });
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut({ duration: 250 });
  };

  const handleResetView = () => {
    if (mapRef.current) {
      fitInitialView(mapRef.current, true);
    }
  };

  return (
    <div className="map-stage" aria-label="Интерактивная карта г. Костаная">
      {mapError ? (
        <div className="map-error-fallback" role="alert">
          <h3>Карта недоступна</h3>
          <p>{mapError}</p>
        </div>
      ) : (
        <div ref={containerRef} className="map-canvas" />
      )}

      <div className="map-top-left-stack">
        {selectedHospital && !isDetailsOpen && (
          <button
            type="button"
            className="map-restore-panel-btn"
            onClick={onRestoreDetails}
            title="Развернуть информационную вкладку выбранного госпиталя"
          >
            <span className="map-restore-panel-btn__badge">№ {selectedHospital.number}</span>
            <span>Открыть сведения</span>
          </button>
        )}

        {tileWarning && !mapError && (
          <div className="map-tile-warning" role="status">
            Часть тайлов OpenStreetMap не загрузилась. Проверьте подключение к интернету.
          </div>
        )}
      </div>

      <div className="map-toolbar" aria-label="Управление картой">
        <button
          type="button"
          className="map-toolbar__btn"
          onClick={handleZoomIn}
          title="Приблизить карту"
          aria-label="Приблизить карту"
        >
          +
        </button>
        <button
          type="button"
          className="map-toolbar__btn"
          onClick={handleZoomOut}
          title="Отдалить карту"
          aria-label="Отдалить карту"
        >
          −
        </button>
        <button
          type="button"
          className="map-toolbar__btn map-toolbar__btn--reset"
          onClick={handleResetView}
          title="Вернуться к исходному масштабу карты"
        >
          Исходный вид
        </button>
        <span className="map-toolbar__zoom" aria-label="Текущий масштаб карты">
          Масштаб: {zoomDisplay}
        </span>
      </div>

      <MapLegend />
    </div>
  );
}
