import type { HospitalRecord } from '../../data/hospitals/types';
import { formatFieldValue } from '../../utils/format';
import './Navigation.css';

export type AppSection = 'map' | 'medics';

interface HeaderProps {
  projectTitle: string;
  mappedCount: number;
  totalCount: number;
  activeSection: AppSection;
  onChangeSection: (section: AppSection) => void;
}

export function ProjectHeader({
  projectTitle,
  mappedCount,
  totalCount,
  activeSection,
  onChangeSection,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="site-header__brand">
        <div className="site-header__eyebrow">
          Интерактивный историко-краеведческий атлас • г. Костанай
        </div>
        <h1 className="site-header__title">{projectTitle}</h1>
        <p className="site-header__subtitle">
          Карта размещения эвакуационных госпиталей периода 1941–1942 гг., 3D-модели зданий и
          архивные материалы.
        </p>
      </div>
      <div className="site-header__right">
        <nav className="site-nav" aria-label="Разделы сайта">
          <button
            type="button"
            className={`site-nav__tab ${activeSection === 'map' ? 'site-nav__tab--active' : ''}`}
            onClick={() => onChangeSection('map')}
            aria-current={activeSection === 'map' ? 'page' : undefined}
          >
            Карта и 3D-модели
          </button>
          <button
            type="button"
            className={`site-nav__tab ${activeSection === 'medics' ? 'site-nav__tab--active' : ''}`}
            onClick={() => onChangeSection('medics')}
            aria-current={activeSection === 'medics' ? 'page' : undefined}
          >
            Медики и фотоархив
          </button>
        </nav>
        <div className="site-header__meta" aria-label="Сводка объектов">
          <span className="site-header__pill">На карте Костаная: {mappedCount}</span>
          <span className="site-header__pill site-header__pill--secondary">
            Всего госпиталей: {totalCount}
          </span>
        </div>
      </div>
    </header>
  );
}

interface SidebarProps {
  mappedHospitals: HospitalRecord[];
  outsideHospitals: HospitalRecord[];
  selectedHospitalId: string | null;
  onSelectHospital: (id: string) => void;
}

export function HospitalSidebar({
  mappedHospitals,
  outsideHospitals,
  selectedHospitalId,
  onSelectHospital,
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="Список эвакуационных госпиталей">
      <div className="sidebar__section">
        <h2 className="sidebar__heading">Госпитали на карте Костаная</h2>
        <p className="sidebar__hint">
          Выберите госпиталь из списка или нажмите на отметку на карте.
        </p>
        <ul className="hospital-list">
          {mappedHospitals.map((hospital) => {
            const isSelected = hospital.id === selectedHospitalId;
            return (
              <li key={hospital.id}>
                <button
                  type="button"
                  className={`hospital-card-btn ${isSelected ? 'hospital-card-btn--active' : ''}`}
                  onClick={() => onSelectHospital(hospital.id)}
                  aria-pressed={isSelected}
                >
                  <div className="hospital-card-btn__top">
                    <span className="hospital-card-btn__num">{hospital.name}</span>
                    {hospital.multiBuildingCount > 1 && (
                      <span className="hospital-card-btn__tag">
                        {hospital.multiBuildingCount} здания
                      </span>
                    )}
                  </div>
                  <div className="hospital-card-btn__addr">
                    {hospital.multiBuildingCount > 1
                      ? 'Несколько адресов (ул. Амангельды, 134; 1 Мая, 111; Ленина, 100 и 100а)'
                      : hospital.addresses[0]?.address ?? hospital.historical.dislocation}
                  </div>
                  <div className="hospital-card-btn__meta">
                    <span>Коек: {formatFieldValue(hospital.historical.beds)}</span>
                    <span>•</span>
                    <span>{formatFieldValue(hospital.historical.operationPeriod)}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {outsideHospitals.length > 0 && (
        <div className="sidebar__section sidebar__section--outside">
          <h2 className="sidebar__heading">Вне карты города (область)</h2>
          <p className="sidebar__hint">
            Объект не наносится на карту Костаная и представлен отдельной исторической справкой.
          </p>
          <ul className="hospital-list">
            {outsideHospitals.map((hospital) => {
              const isSelected = hospital.id === selectedHospitalId;
              return (
                <li key={hospital.id}>
                  <button
                    type="button"
                    className={`hospital-card-btn hospital-card-btn--outside ${
                      isSelected ? 'hospital-card-btn--active' : ''
                    }`}
                    onClick={() => onSelectHospital(hospital.id)}
                    aria-pressed={isSelected}
                  >
                    <div className="hospital-card-btn__top">
                      <span className="hospital-card-btn__num">
                        Справка: {hospital.name}
                      </span>
                      <span className="hospital-card-btn__tag hospital-card-btn__tag--muted">
                        Без модели
                      </span>
                    </div>
                    <div className="hospital-card-btn__addr">
                      {hospital.historical.dislocation}
                    </div>
                    <div className="hospital-card-btn__meta">
                      <span>Коек: {formatFieldValue(hospital.historical.beds)}</span>
                      <span>•</span>
                      <span>{formatFieldValue(hospital.historical.operationPeriod)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </aside>
  );
}
