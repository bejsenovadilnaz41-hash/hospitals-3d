import type { HospitalRecord } from '../../data/hospitals/types';
import { formatCoordinates, formatFieldValue } from '../../utils/format';
import './HistoricalPanel.css';

interface HospitalDetailsPanelProps {
  hospital: HospitalRecord;
  is3DOpen: boolean;
  onCollapse: () => void;
  onClose: () => void;
  onCenterOnMap: (id: string) => void;
  onOpen3D: (id: string) => void;
}

export function HospitalDetailsPanel({
  hospital,
  is3DOpen,
  onCollapse,
  onClose,
  onCenterOnMap,
  onOpen3D,
}: HospitalDetailsPanelProps) {
  const isOutsideMap = !hospital.mapMarker;
  const has3DModel = hospital.model.status === 'ready' && !!hospital.model.path;

  return (
    <aside
      className="details-panel"
      aria-label={`Сведения о госпитале № ${hospital.number}`}
    >
      <div className="details-panel__header">
        <div>
          <div className="details-panel__scope">
            {isOutsideMap
              ? 'Карабалыкский район • Справка вне карты'
              : 'г. Костанай • Отметка на карте'}
          </div>
          <h2 className="details-panel__title">{hospital.historical.title}</h2>
        </div>
        <div className="details-panel__header-btns">
          <button
            type="button"
            className="details-panel__collapse"
            onClick={onCollapse}
            aria-label="Свернуть информационную вкладку"
            title="Свернуть вкладку, чтобы не закрывать карту или 3D-вид"
          >
            Свернуть
          </button>
          <button
            type="button"
            className="details-panel__close"
            onClick={onClose}
            aria-label="Закрыть карточку госпиталя"
            title="Закрыть"
          >
            ✕
          </button>
        </div>
      </div>

      {(!isOutsideMap || has3DModel) && (
        <div className="details-panel__actions">
          {has3DModel && (
            <button
              type="button"
              className="details-panel__3d-btn"
              onClick={() => onOpen3D(hospital.id)}
            >
              {is3DOpen
                ? 'Скрыть окно и показать 3D-модель'
                : 'Открыть 3D-модель здания'}
            </button>
          )}
          {!isOutsideMap && (
            <button
              type="button"
              className="details-panel__focus-btn"
              onClick={() => onCenterOnMap(hospital.id)}
            >
              {is3DOpen ? 'Вернуться и показать на карте' : 'Показать отметку на карте'}
            </button>
          )}
        </div>
      )}

      {isOutsideMap && (
        <div className="details-callout details-callout--brown">
          По решению заказчика госпиталь № 1864 (Карабалыкский район) размещается отдельной
          исторической справкой и не добавляется на карту Костаная и в 3D-модели.
        </div>
      )}

      {hospital.multiBuildingCount > 1 && (
        <section className="details-section details-callout details-callout--amber">
          <h3 className="details-section__heading">
            Адреса размещения ({hospital.multiBuildingCount} здания)
          </h3>
          <ul className="address-list">
            {hospital.addresses.map((addr) => (
              <li key={addr.id} className="address-list__item">
                <strong>{addr.buildingName}</strong> — {addr.address}
                {addr.oldAddress ? ` (старый адрес: ${addr.oldAddress})` : ''}
                {addr.modernAddress ? ` (ныне ${addr.modernAddress})` : ''}
              </li>
            ))}
          </ul>
          {hospital.multiBuildingNote && (
            <p className="details-note">{hospital.multiBuildingNote}</p>
          )}
        </section>
      )}

      <section className="details-section">
        <h3 className="details-section__heading">Подтверждённые сведения</h3>
        <dl className="details-dl">
          <div className="details-dl__row">
            <dt>Номер госпиталя</dt>
            <dd>№ {hospital.number}</dd>
          </div>
          <div className="details-dl__row">
            <dt>Ёмкость (коек)</dt>
            <dd>{formatFieldValue(hospital.historical.beds)}</dd>
          </div>
          <div className="details-dl__row">
            <dt>Дислокация (по документу)</dt>
            <dd>{formatFieldValue(hospital.historical.dislocation)}</dd>
          </div>
          {hospital.historical.kmlDescription && (
            <div className="details-dl__row">
              <dt>Описание метки на карте</dt>
              <dd>{hospital.historical.kmlDescription}</dd>
            </div>
          )}
          <div className="details-dl__row">
            <dt>Период деятельности (развёртывания)</dt>
            <dd>{formatFieldValue(hospital.historical.operationPeriod)}</dd>
          </div>
          <div className="details-dl__row">
            <dt>Руководящий и врачебный состав</dt>
            <dd>
              {formatFieldValue(hospital.historical.staff)}
              {hospital.historical.staffNote && (
                <p className="details-subnote">{hospital.historical.staffNote}</p>
              )}
            </dd>
          </div>
          <div className="details-dl__row">
            <dt>Координаты</dt>
            <dd className="details-coords">{formatCoordinates(hospital.coordinates)}</dd>
          </div>
        </dl>
      </section>

      <section className="details-section">
        <h3 className="details-section__heading">3D-модель и габариты</h3>
        <dl className="details-dl details-dl--compact">
          <div className="details-dl__row">
            <dt>Статус 3D-модели</dt>
            <dd>
              {hospital.model.note}
              {hospital.model.modelBuildingAddress && (
                <p className="details-subnote">
                  Привязка модели: {hospital.model.modelBuildingAddress}
                </p>
              )}
            </dd>
          </div>
          {hospital.dimensions.lengthM !== null && (
            <div className="details-dl__row">
              <dt>Габариты в масштабе (k = {hospital.dimensions.provisionalScaleK})</dt>
              <dd>
                {hospital.dimensions.lengthM} × {hospital.dimensions.widthM} ×{' '}
                {hospital.dimensions.heightM} м
                {hospital.dimensions.originalAsDrawnM && (
                  <p className="details-subnote">
                    Исходно как нарисовано: {hospital.dimensions.originalAsDrawnM.length} ×{' '}
                    {hospital.dimensions.originalAsDrawnM.width} ×{' '}
                    {hospital.dimensions.originalAsDrawnM.height} м
                  </p>
                )}
              </dd>
            </div>
          )}
          {hospital.model.azimuthSource && (
            <div className="details-dl__row">
              <dt>Ориентация фасада</dt>
              <dd>{hospital.model.azimuthSource}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="details-section">
        <h3 className="details-section__heading">Дополняемые разделы (этапы 4–6)</h3>
        <dl className="details-dl details-dl--compact">
          <div className="details-dl__row">
            <dt>История здания</dt>
            <dd>{formatFieldValue(hospital.historical.buildingHistory)}</dd>
          </div>
          <div className="details-dl__row">
            <dt>Количество пациентов</dt>
            <dd>{formatFieldValue(hospital.historical.patientCount)}</dd>
          </div>
          <div className="details-dl__row">
            <dt>Особенности деятельности</dt>
            <dd>{formatFieldValue(hospital.historical.activityFeatures)}</dd>
          </div>
        </dl>
      </section>

      <section className="details-section">
        <h3 className="details-section__heading">Источники</h3>
        <ul className="sources-list">
          {hospital.sources.map((src) => (
            <li key={src}>{src}</li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
