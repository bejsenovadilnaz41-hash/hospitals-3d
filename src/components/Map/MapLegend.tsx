import { useState } from 'react';

export function MapLegend() {
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 820 : false,
  );

  return (
    <aside
      className={`map-legend ${collapsed ? 'map-legend--collapsed' : ''}`}
      aria-label="Легенда карты"
    >
      <div className="map-legend__header">
        <span className="map-legend__title">Легенда карты</span>
        <button
          type="button"
          className="map-legend__toggle"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          title={collapsed ? 'Развернуть легенду карты' : 'Свернуть легенду карты'}
        >
          {collapsed ? 'Показать' : 'Свернуть'}
        </button>
      </div>

      {!collapsed && (
        <>
          <ul className="map-legend__list">
            <li className="map-legend__item">
              <span className="map-legend__swatch map-legend__swatch--single" aria-hidden="true" />
              <span>Эвакогоспиталь (1 здание на карте)</span>
            </li>
            <li className="map-legend__item">
              <span className="map-legend__swatch map-legend__swatch--multi" aria-hidden="true" />
              <span>№ 3597 (развёрнут в 3 зданиях; привязка точки уточняется)</span>
            </li>
            <li className="map-legend__item">
              <span className="map-legend__swatch map-legend__swatch--active" aria-hidden="true" />
              <span>Выбранный госпиталь</span>
            </li>
          </ul>
          <div className="map-legend__footnote">
            Госпиталь № 1864 (Карабалыкский р-н) размещён отдельной справкой вне карты города.
          </div>
        </>
      )}
    </aside>
  );
}
