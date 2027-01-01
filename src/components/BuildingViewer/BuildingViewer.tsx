import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { HospitalRecord } from '../../data/hospitals/types';
import './BuildingViewer.css';

export interface BuildingViewerProps {
  hospital: HospitalRecord;
  isDetailsOpen?: boolean;
  onToggleDetails?: () => void;
  onBackToMap: () => void;
}

type CameraPreset = 'default' | 'front' | 'top' | 'side' | 'interior_angle';
type SectionMode = 'full' | 'floor2' | 'floor1';

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        const std = mat as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.dispose();
      }
    }
  });
}

export function BuildingViewer({
  hospital,
  isDetailsOpen = false,
  onToggleDetails,
  onBackToMap,
}: BuildingViewerProps) {
  const viewerRootRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000));
  const boundsRef = useRef<{ center: THREE.Vector3; radius: number; size: THREE.Vector3 } | null>(
    null,
  );

  const [loading, setLoading] = useState<boolean>(true);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [hudCollapsed, setHudCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 1100 : false,
  );

  const [sectionMode, setSectionMode] = useState<SectionMode>('full');
  const [cutHeightM, setCutHeightM] = useState<number>(4);
  const [maxCutHeightM, setMaxCutHeightM] = useState<number>(16);

  const applyCameraPreset = useCallback((preset: CameraPreset) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const bounds = boundsRef.current;
    if (!camera || !controls || !bounds) return;

    const { center, radius } = bounds;
    const dist = Math.max(radius * 2.35, 14);

    if (preset === 'default') {
      camera.position.set(
        center.x + dist * 0.62,
        center.y + dist * 0.44,
        center.z + dist * 0.72,
      );
    } else if (preset === 'front') {
      camera.position.set(center.x, center.y + dist * 0.14, center.z + dist * 1.02);
    } else if (preset === 'top') {
      camera.position.set(center.x, center.y + dist * 1.25, center.z + dist * 0.08);
    } else if (preset === 'side') {
      camera.position.set(center.x + dist * 1.05, center.y + dist * 0.22, center.z);
    } else if (preset === 'interior_angle') {
      camera.position.set(
        center.x + dist * 0.35,
        center.y + dist * 0.92,
        center.z + dist * 0.58,
      );
    }

    controls.target.copy(center);
    controls.update();
  }, []);

  // Сбрасываем режим разреза при смене здания
  useEffect(() => {
    setSectionMode('full');
  }, [hospital.id]);

  // Синхронизируем видимость узлов (крыша / этаж_2) и горизонтальное сечение Three.js
  useEffect(() => {
    const root = modelRootRef.current;
    if (!root) return;

    root.traverse((obj) => {
      if (obj.name === 'крыша') {
        obj.visible = sectionMode === 'full';
      } else if (obj.name === 'этаж_2') {
        obj.visible = sectionMode !== 'floor1';
      } else if (obj.name === 'этаж_1') {
        obj.visible = true;
      }
    });

    clipPlaneRef.current.constant = sectionMode === 'full' ? 1000 : cutHeightM;
  }, [sectionMode, cutHeightM]);

  const selectSectionMode = (mode: SectionMode) => {
    const sizeY = boundsRef.current?.size.y ?? hospital.dimensions.heightM ?? 14;
    if (mode === 'full') {
      setSectionMode('full');
      applyCameraPreset('default');
    } else if (mode === 'floor2') {
      setCutHeightM(Number((sizeY * 0.68).toFixed(1)));
      setSectionMode('floor2');
      applyCameraPreset('interior_angle');
    } else if (mode === 'floor1') {
      setCutHeightM(Number(Math.min(sizeY * 0.26, 3.6).toFixed(1)));
      setSectionMode('floor1');
      applyCameraPreset('interior_angle');
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === viewerRootRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const root = viewerRootRef.current;
    if (!root) return;
    try {
      if (document.fullscreenElement === root) {
        await document.exitFullscreen();
      } else if (root.requestFullscreen) {
        await root.requestFullscreen();
      }
    } catch {
      // Игнорируем отказ браузера в полноэкранном режиме
    }
  };

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host || !hospital.model.path) {
      setLoading(false);
      setErrorMsg('Для выбранного госпиталя 3D-модель не указана.');
      return;
    }

    let disposed = false;
    setLoading(true);
    setLoadProgress(null);
    setErrorMsg(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      setLoading(false);
      setErrorMsg(
        err instanceof Error
          ? `Не удалось инициализировать WebGL: ${err.message}`
          : 'WebGL недоступен в этом браузере.',
      );
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 800, host.clientHeight || 540);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;

    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xefe8da);

    const width = host.clientWidth || 800;
    const height = host.clientHeight || 540;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.2, 800);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.minPolarAngle = 0.04;
    controls.maxPolarAngle = Math.PI * 0.495;
    controlsRef.current = controls;

    // Освещение и мягкие тени
    const hemiLight = new THREE.HemisphereLight(0xfff9ee, 0x7b7163, 1.08);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff6e5, 1.38);
    sunLight.position.set(36, 52, 42);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0xd9e6f2, 0.55);
    fillLight.position.set(-32, 24, -36);
    scene.add(fillLight);

    // Опорная плоскость и метровая сетка
    const groundGeo = new THREE.CircleGeometry(95, 64);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xe6decb,
      roughness: 0.96,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(80, 40, 0xb8aa93, 0xd8cebc);
    grid.position.y = -0.01;
    scene.add(grid);

    let loadedRoot: THREE.Group | null = null;
    const loader = new GLTFLoader();
    const base = import.meta.env.BASE_URL.endsWith('/')
      ? import.meta.env.BASE_URL
      : `${import.meta.env.BASE_URL}/`;
    const modelUrl = `${base}${hospital.model.path}`;

    loader.load(
      modelUrl,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }

        const root = gltf.scene;
        loadedRoot = root;
        modelRootRef.current = root;

        const maxAniso = renderer.capabilities.getMaxAnisotropy();
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mat of mats) {
              const std = mat as THREE.MeshStandardMaterial;
              std.clippingPlanes = [clipPlaneRef.current];
              std.clipShadows = true;
              if (std.map) {
                std.map.colorSpace = THREE.SRGBColorSpace;
                std.map.anisotropy = Math.min(8, maxAniso);
                std.map.needsUpdate = true;
              }
            }
          }
        });

        // Центрируем модель по X/Z и ставим основание на Y = 0
        const box = new THREE.Box3().setFromObject(root);
        const rawCenter = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(rawCenter);
        box.getSize(size);

        root.position.set(-rawCenter.x, -box.min.y, -rawCenter.z);
        scene.add(root);

        const centeredBox = new THREE.Box3().setFromObject(root);
        const center = new THREE.Vector3();
        centeredBox.getCenter(center);
        const sphere = new THREE.Sphere();
        centeredBox.getBoundingSphere(sphere);

        boundsRef.current = { center, radius: sphere.radius, size };
        setMaxCutHeightM(Number(Math.max(size.y, 6).toFixed(1)));
        clipPlaneRef.current.constant = 1000;

        const shadowRange = Math.max(sphere.radius * 1.6, 20);
        sunLight.shadow.camera.left = -shadowRange;
        sunLight.shadow.camera.right = shadowRange;
        sunLight.shadow.camera.top = shadowRange;
        sunLight.shadow.camera.bottom = -shadowRange;
        sunLight.shadow.camera.near = 1;
        sunLight.shadow.camera.far = shadowRange * 4;
        sunLight.shadow.camera.updateProjectionMatrix();

        controls.minDistance = Math.max(sphere.radius * 0.45, 4);
        controls.maxDistance = Math.max(sphere.radius * 6.5, 90);

        applyCameraPreset('default');
        setLoading(false);
      },
      (progressEvent) => {
        if (disposed) return;
        if (progressEvent.total > 0) {
          setLoadProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
        }
      },
      (err) => {
        if (disposed) return;
        setLoading(false);
        setErrorMsg(
          err instanceof Error
            ? `Ошибка загрузки 3D-модели: ${err.message}`
            : 'Не удалось загрузить 3D-модель здания.',
        );
      },
    );

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const w = host.clientWidth;
            const h = host.clientHeight;
            if (w > 0 && h > 0) {
              camera.aspect = w / h;
              camera.updateProjectionMatrix();
              renderer.setSize(w, h);
            }
          })
        : null;
    resizeObserver?.observe(host);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      controls.dispose();
      if (loadedRoot) {
        disposeObject3D(loadedRoot);
      }
      modelRootRef.current = null;
      groundGeo.dispose();
      groundMat.dispose();
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) {
        grid.material.forEach((m) => m.dispose());
      } else {
        grid.material.dispose();
      }
      renderer.dispose();
      cameraRef.current = null;
      controlsRef.current = null;
      boundsRef.current = null;
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [hospital.id, hospital.model.path, reloadKey, applyCameraPreset]);

  const dims = hospital.dimensions;

  return (
    <section
      ref={viewerRootRef}
      className="viewer-stage"
      aria-label={`3D-просмотр здания: ${hospital.name}`}
    >
      <div className="viewer-topbar">
        <div className="viewer-topbar__left">
          <button type="button" className="viewer-btn viewer-btn--back" onClick={onBackToMap}>
            ← Назад к карте
          </button>
          <div className="viewer-topbar__title">
            <strong>{hospital.name}</strong>
            <span>
              {hospital.model.modelBuildingAddress
                ? hospital.model.modelBuildingAddress
                : hospital.addresses[0]?.address ?? hospital.historical.dislocation}
            </span>
          </div>
        </div>

        <div className="viewer-topbar__controls" role="toolbar" aria-label="Ракурсы и режим экрана">
          <button
            type="button"
            className="viewer-btn"
            onClick={() => applyCameraPreset('default')}
            disabled={loading || !!errorMsg}
          >
            Исходный ракурс
          </button>
          <button
            type="button"
            className="viewer-btn"
            onClick={() => applyCameraPreset('front')}
            disabled={loading || !!errorMsg}
          >
            Фасад
          </button>
          <button
            type="button"
            className="viewer-btn"
            onClick={() => applyCameraPreset('side')}
            disabled={loading || !!errorMsg}
          >
            Сбоку
          </button>
          <button
            type="button"
            className="viewer-btn"
            onClick={() => applyCameraPreset('top')}
            disabled={loading || !!errorMsg}
          >
            Крыша / сверху
          </button>
          {onToggleDetails && (
            <button
              type="button"
              className="viewer-btn"
              onClick={onToggleDetails}
              aria-pressed={isDetailsOpen}
            >
              {isDetailsOpen ? 'Скрыть сведения' : 'Сведения о госпитале'}
            </button>
          )}
          <button
            type="button"
            className="viewer-btn viewer-btn--accent"
            onClick={toggleFullscreen}
          >
            {isFullscreen ? 'Выйти из полноэкранного' : 'Во весь экран'}
          </button>
        </div>
      </div>

      {/* Панель просмотра внутренней планировки и этажей (разрез) */}
      <div className="viewer-interior-bar" role="toolbar" aria-label="Вид внутри и поэтажный разрез">
        <span className="viewer-interior-bar__label">Планировка и разрез:</span>
        <button
          type="button"
          className={`viewer-btn viewer-btn--small ${sectionMode === 'full' ? 'viewer-btn--active' : ''}`}
          onClick={() => selectSectionMode('full')}
          disabled={loading || !!errorMsg}
        >
          Весь дом
        </button>
        <button
          type="button"
          className={`viewer-btn viewer-btn--small ${sectionMode === 'floor2' ? 'viewer-btn--active' : ''}`}
          onClick={() => selectSectionMode('floor2')}
          disabled={loading || !!errorMsg}
        >
          Внутри: 2 этаж
        </button>
        <button
          type="button"
          className={`viewer-btn viewer-btn--small ${sectionMode === 'floor1' ? 'viewer-btn--active' : ''}`}
          onClick={() => selectSectionMode('floor1')}
          disabled={loading || !!errorMsg}
        >
          Внутри: 1 этаж
        </button>
        <button
          type="button"
          className="viewer-btn viewer-btn--small"
          onClick={() => {
            if (sectionMode === 'full') {
              const sizeY = boundsRef.current?.size.y ?? hospital.dimensions.heightM ?? 14;
              setCutHeightM(Number(Math.min(sizeY * 0.26, 3.6).toFixed(1)));
              setSectionMode('floor1');
            }
            applyCameraPreset('top');
          }}
          disabled={loading || !!errorMsg}
        >
          План сверху
        </button>

        {sectionMode !== 'full' && (
          <label className="viewer-cut-slider">
            <span>Срез: {cutHeightM.toFixed(1)} м</span>
            <input
              type="range"
              min={0.8}
              max={maxCutHeightM}
              step={0.2}
              value={cutHeightM}
              onChange={(e) => setCutHeightM(Number(e.target.value))}
            />
          </label>
        )}
      </div>

      {sectionMode !== 'full' && (
        <div className="viewer-interior-notice" role="note">
          {hospital.interior.note}
        </div>
      )}

      <div ref={canvasHostRef} className="viewer-canvas-host" />

      {loading && (
        <div className="viewer-overlay" role="status" aria-live="polite">
          <div className="viewer-spinner" aria-hidden="true" />
          <div className="viewer-overlay__text">
            Загрузка 3D-модели{loadProgress !== null ? ` (${loadProgress} %)` : '…'}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="viewer-overlay viewer-overlay--error" role="alert">
          <div className="viewer-overlay__text">{errorMsg}</div>
          <button
            type="button"
            className="viewer-btn viewer-btn--accent"
            onClick={() => setReloadKey((k) => k + 1)}
          >
            Повторить загрузку
          </button>
        </div>
      )}

      <div className="viewer-hud">
        {hudCollapsed ? (
          <button
            type="button"
            className="viewer-btn viewer-hud__toggle-pill"
            onClick={() => setHudCollapsed(false)}
          >
            Показать справку о масштабе и ориентации
          </button>
        ) : (
          <>
            <div className="viewer-hud__card">
              <div className="viewer-hud__head-row">
                <span className="viewer-hud__heading">Масштаб и габариты (в метрах)</span>
                <button
                  type="button"
                  className="viewer-hud__collapse-btn"
                  onClick={() => setHudCollapsed(true)}
                >
                  Свернуть
                </button>
              </div>
              <div className="viewer-hud__row">
                <span>В модели (k = {dims.provisionalScaleK ?? '—'}):</span>
                <strong>
                  {dims.lengthM ?? '—'} × {dims.widthM ?? '—'} × {dims.heightM ?? '—'} м
                </strong>
              </div>
              {dims.originalAsDrawnM && (
                <div className="viewer-hud__row">
                  <span>Исходно как нарисовано:</span>
                  <span>
                    {dims.originalAsDrawnM.length} × {dims.originalAsDrawnM.width} ×{' '}
                    {dims.originalAsDrawnM.height} м
                  </span>
                </div>
              )}
              <div className="viewer-hud__note">{dims.note}</div>
            </div>

            <div className="viewer-hud__card">
              <div className="viewer-hud__heading">Ориентация и управление</div>
              <div className="viewer-hud__note">
                {hospital.model.azimuthSource ?? 'Ориентация не подтверждена по фотографиям.'}
              </div>
              <div className="viewer-hud__controls-hint">
                ЛКМ — вращение 360° • Колесо — масштаб • ПКМ — перемещение • Сетка: шаг 2 м
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export default BuildingViewer;
