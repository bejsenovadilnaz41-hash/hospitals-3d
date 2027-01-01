import { Suspense, lazy, useState } from 'react';
import {
  findHospitalById,
  hospitalsDataset,
  mappedHospitals,
  outsideMapHospitals,
} from './data/hospitals';
import { KostanayMap } from './components/Map/KostanayMap';
import {
  type AppSection,
  HospitalSidebar,
  ProjectHeader,
} from './components/Navigation/Navigation';
import { HospitalDetailsPanel } from './components/HistoricalPanel/HospitalDetailsPanel';
import { MedicsArchive } from './components/MedicsArchive';

const LazyBuildingViewer = lazy(() => import('./components/BuildingViewer/BuildingViewer'));

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('map');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);
  const [focusRequestId, setFocusRequestId] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'map' | '3d'>('map');

  const selectedHospital = findHospitalById(selectedHospitalId);
  const isShowing3D =
    activeSection === 'map' &&
    viewMode === '3d' &&
    selectedHospital !== null &&
    selectedHospital.model.status === 'ready' &&
    selectedHospital.model.path !== null;
  const showDetailsPanel = selectedHospital !== null && isDetailsOpen;

  const handleSelectHospital = (id: string) => {
    const target = findHospitalById(id);
    setSelectedHospitalId(id);
    setFocusRequestId((n) => n + 1);
    if (viewMode === '3d') {
      if (!target || target.model.status !== 'ready') {
        setViewMode('map');
        setIsDetailsOpen(true);
      } else {
        setIsDetailsOpen(false);
      }
    } else {
      setIsDetailsOpen(true);
    }
  };

  const handleCenterOnMap = (id: string) => {
    setActiveSection('map');
    setSelectedHospitalId(id);
    setViewMode('map');
    // Сворачиваем карточку, чтобы не мешать обзору карты и метки; вернуть можно кнопкой на карте
    setIsDetailsOpen(false);
    setFocusRequestId((n) => n + 1);
  };

  const handleOpen3D = (id: string) => {
    const target = findHospitalById(id);
    if (!target || target.model.status !== 'ready') return;
    setActiveSection('map');
    setSelectedHospitalId(id);
    setViewMode('3d');
    setIsDetailsOpen(false);
  };

  return (
    <div className="app-shell">
      <ProjectHeader
        projectTitle={hospitalsDataset.projectTitle}
        mappedCount={hospitalsDataset.sourceVerification.mappedHospitalsCount}
        totalCount={hospitalsDataset.sourceVerification.totalHospitalsCount}
        activeSection={activeSection}
        onChangeSection={setActiveSection}
      />

      {activeSection === 'medics' ? (
        <MedicsArchive
          onOpenHospitalOnMap={(id) => {
            setActiveSection('map');
            setSelectedHospitalId(id);
            setViewMode('map');
            setIsDetailsOpen(true);
            setFocusRequestId((n) => n + 1);
          }}
        />
      ) : (
        <main
          className={`app-workspace ${showDetailsPanel ? 'app-workspace--with-panel' : ''} ${
            isShowing3D ? 'app-workspace--3d' : ''
          }`}
        >
          <HospitalSidebar
            mappedHospitals={mappedHospitals}
            outsideHospitals={outsideMapHospitals}
            selectedHospitalId={selectedHospitalId}
            onSelectHospital={handleSelectHospital}
          />

          {isShowing3D && selectedHospital ? (
            <Suspense
              fallback={
                <div className="viewer-suspense-fallback" role="status">
                  Инициализация 3D-просмотрщика…
                </div>
              }
            >
              <LazyBuildingViewer
                hospital={selectedHospital}
                isDetailsOpen={showDetailsPanel}
                onToggleDetails={() => setIsDetailsOpen((v) => !v)}
                onBackToMap={() => {
                  setViewMode('map');
                  setIsDetailsOpen(false);
                }}
              />
            </Suspense>
          ) : (
            <KostanayMap
              hospitals={mappedHospitals}
              selectedHospitalId={selectedHospitalId}
              selectedHospital={selectedHospital}
              isDetailsOpen={showDetailsPanel}
              focusRequestId={focusRequestId}
              onSelectHospital={handleSelectHospital}
              onRestoreDetails={() => setIsDetailsOpen(true)}
            />
          )}

          {showDetailsPanel && selectedHospital && (
            <HospitalDetailsPanel
              hospital={selectedHospital}
              is3DOpen={isShowing3D}
              onCollapse={() => setIsDetailsOpen(false)}
              onClose={() => {
                setIsDetailsOpen(false);
                if (!isShowing3D) {
                  setSelectedHospitalId(null);
                }
              }}
              onCenterOnMap={handleCenterOnMap}
              onOpen3D={handleOpen3D}
            />
          )}
        </main>
      )}
    </div>
  );
}

export default App;
