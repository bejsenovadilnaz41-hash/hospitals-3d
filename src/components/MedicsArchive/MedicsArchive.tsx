import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import publishedManifest from '../../data/medics/published.json';
import type {
  MedicHospitalScope,
  MedicPhotoRecord,
  PublishedMedicsManifest,
} from '../../data/medics/types';
import { allHospitals } from '../../data/hospitals';
import {
  deleteLocalMedic,
  fileToOptimizedDataUrl,
  loadLocalMedics,
  parseMedicsArchiveJson,
  saveLocalMedic,
  serializeMedicsArchive,
} from '../../utils/medicsDb';
import './MedicsArchive.css';

interface MedicsArchiveProps {
  onOpenHospitalOnMap: (hospitalId: string) => void;
}

const SCOPE_LABELS: Record<MedicHospitalScope, string> = {
  '2445': 'Эвакогоспиталь № 2445',
  '2446': 'Эвакогоспиталь № 2446',
  '3597': 'Эвакогоспиталь № 3597',
  '3598': 'Эвакогоспиталь № 3598',
  '1864': 'Эвакогоспиталь № 1864 (Карабалык)',
  general: 'Общий фотоархив госпиталей',
};

interface FormDraft {
  id: string | null;
  hospitalId: MedicHospitalScope;
  fullName: string;
  roleOrRank: string;
  photoCaption: string;
  yearsOrDate: string;
  biography: string;
  source: string;
  imageDataUrl: string;
  fileName: string;
}

const EMPTY_DRAFT: FormDraft = {
  id: null,
  hospitalId: '2445',
  fullName: '',
  roleOrRank: '',
  photoCaption: '',
  yearsOrDate: '',
  biography: '',
  source: 'Государственный архив Костанайской области',
  imageDataUrl: '',
  fileName: '',
};

const PUBLISHED_ITEMS: MedicPhotoRecord[] = (
  (publishedManifest as PublishedMedicsManifest).items ?? []
).map((item) => ({
  ...item,
  origin: 'published',
}));

export function MedicsArchive({ onOpenHospitalOnMap }: MedicsArchiveProps) {
  const [localItems, setLocalItems] = useState<MedicPhotoRecord[]>([]);
  const [filterScope, setFilterScope] = useState<'all' | MedicHospitalScope>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [draft, setDraft] = useState<FormDraft>(EMPTY_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [activeRecord, setActiveRecord] = useState<MedicPhotoRecord | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    loadLocalMedics().then((items) => {
      if (active) setLocalItems(items);
    });
    return () => {
      active = false;
    };
  }, []);

  const allRecords = useMemo(() => {
    const merged = new Map<string, MedicPhotoRecord>();
    for (const item of PUBLISHED_ITEMS) merged.set(item.id, item);
    for (const item of localItems) merged.set(item.id, item);
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [localItems]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRecords.filter((rec) => {
      if (filterScope !== 'all' && rec.hospitalId !== filterScope) return false;
      if (!q) return true;
      return (
        rec.fullName.toLowerCase().includes(q) ||
        rec.roleOrRank.toLowerCase().includes(q) ||
        rec.photoCaption.toLowerCase().includes(q) ||
        rec.biography.toLowerCase().includes(q)
      );
    });
  }, [allRecords, filterScope, searchQuery]);

  const openCreateForm = () => {
    setDraft({
      ...EMPTY_DRAFT,
      hospitalId: filterScope !== 'all' ? filterScope : '2445',
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (rec: MedicPhotoRecord) => {
    setDraft({
      id: rec.id,
      hospitalId: rec.hospitalId,
      fullName: rec.fullName,
      roleOrRank: rec.roleOrRank,
      photoCaption: rec.photoCaption,
      yearsOrDate: rec.yearsOrDate,
      biography: rec.biography,
      source: rec.source,
      imageDataUrl: rec.imageDataUrl,
      fileName: rec.fileName,
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handlePhotoFileChange = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const dataUrl = await fileToOptimizedDataUrl(file);
      setDraft((prev) => ({
        ...prev,
        imageDataUrl: dataUrl,
        fileName: file.name,
      }));
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Не удалось обработать изображение.',
      );
    }
  };

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setFormError(null);

    if (!draft.imageDataUrl) {
      setFormError('Выберите файл фотографии для загрузки.');
      return;
    }
    if (!draft.fullName.trim()) {
      setFormError('Укажите ФИО медика или название снимка.');
      return;
    }
    if (!draft.biography.trim() && !draft.photoCaption.trim()) {
      setFormError('Добавьте подпись к фотографии или биографию медика.');
      return;
    }

    setIsSaving(true);
    try {
      const record: MedicPhotoRecord = {
        id: draft.id ?? `medic-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        hospitalId: draft.hospitalId,
        fullName: draft.fullName.trim(),
        roleOrRank: draft.roleOrRank.trim(),
        photoCaption: draft.photoCaption.trim(),
        yearsOrDate: draft.yearsOrDate.trim(),
        biography: draft.biography.trim(),
        source: draft.source.trim() || 'Государственный архив Костанайской области',
        imageDataUrl: draft.imageDataUrl,
        fileName: draft.fileName || 'photo.jpg',
        origin: 'local_browser',
        createdAt: new Date().toISOString(),
      };

      await saveLocalMedic(record);
      const updated = await loadLocalMedics();
      setLocalItems(updated);
      setIsFormOpen(false);
      setStatusMessage(`Карточка «${record.fullName}» сохранена в браузере.`);
      if (activeRecord?.id === record.id) {
        setActiveRecord(record);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Не удалось сохранить запись в базу браузера.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (rec: MedicPhotoRecord) => {
    if (rec.origin === 'published') {
      setStatusMessage('Опубликованные записи проекта удаляются через обновление файла данных.');
      return;
    }
    if (!window.confirm(`Удалить карточку «${rec.fullName}»?`)) return;
    await deleteLocalMedic(rec.id);
    const updated = await loadLocalMedics();
    setLocalItems(updated);
    if (activeRecord?.id === rec.id) setActiveRecord(null);
    setStatusMessage(`Карточка «${rec.fullName}» удалена.`);
  };

  const handleExportArchive = () => {
    const jsonText = serializeMedicsArchive(allRecords);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'medics-archive.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage(
      `Экспортировано записей: ${allRecords.length}. Файл medics-archive.json можно добавить в проект перед публикацией.`,
    );
  };

  const handleImportFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseMedicsArchiveJson(text);
      if (imported.length === 0) {
        setStatusMessage('В выбранном файле не найдено корректных карточек.');
        return;
      }
      for (const item of imported) {
        await saveLocalMedic(item);
      }
      setLocalItems(await loadLocalMedics());
      setStatusMessage(`Импортировано карточек в локальный архив: ${imported.length}.`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? `Ошибка импорта: ${err.message}` : 'Не удалось импортировать JSON.',
      );
    }
  };

  return (
    <div className="medics-page">
      <div className="medics-toolbar">
        <div className="medics-toolbar__intro">
          <h2 className="medics-toolbar__title">Медики и фотоархив эвакогоспиталей</h2>
          <p className="medics-toolbar__desc">
            Загружайте фотографии врачей, медсестёр и сотрудников госпиталей с подписями и
            биографиями. Загруженные материалы сохраняются локально в базе этого браузера; для
            публикации на общем сайте используйте экспорт JSON.
          </p>
        </div>

        <div className="medics-toolbar__actions">
          <button
            type="button"
            className="medics-btn medics-btn--primary"
            onClick={openCreateForm}
          >
            + Загрузить фото и биографию
          </button>
          <button
            type="button"
            className="medics-btn"
            onClick={handleExportArchive}
            disabled={allRecords.length === 0}
            title="Скачать JSON-архив для переноса или публикации на сайте"
          >
            Экспорт JSON ({allRecords.length})
          </button>
          <button
            type="button"
            className="medics-btn"
            onClick={() => importInputRef.current?.click()}
          >
            Импорт JSON
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={handleImportFile}
          />
        </div>
      </div>

      {statusMessage && (
        <div className="medics-status" role="status">
          <span>{statusMessage}</span>
          <button
            type="button"
            className="medics-status__close"
            onClick={() => setStatusMessage(null)}
            aria-label="Скрыть уведомление"
          >
            ✕
          </button>
        </div>
      )}

      <div className="medics-filters">
        <div className="medics-filters__chips" role="group" aria-label="Фильтр по госпиталям">
          <button
            type="button"
            className={`medics-chip ${filterScope === 'all' ? 'medics-chip--active' : ''}`}
            onClick={() => setFilterScope('all')}
          >
            Все ({allRecords.length})
          </button>
          {(['2445', '2446', '3597', '3598', '1864', 'general'] as MedicHospitalScope[]).map(
            (scope) => (
              <button
                key={scope}
                type="button"
                className={`medics-chip ${filterScope === scope ? 'medics-chip--active' : ''}`}
                onClick={() => setFilterScope(scope)}
              >
                {scope === 'general' ? 'Общий архив' : `№ ${scope}`}
              </button>
            ),
          )}
        </div>

        <input
          type="search"
          className="medics-search"
          placeholder="Поиск по ФИО, подписи или биографии…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Поиск по медикам и подписям"
        />
      </div>

      <div className="medics-content">
        <div className="medics-gallery">
          {filteredRecords.length === 0 ? (
            <div className="medics-empty">
              <h3>Фотографии и биографии пока не добавлены</h3>
              <p>
                {allRecords.length === 0
                  ? 'Нажмите «+ Загрузить фото и биографию», чтобы добавить первый снимок сотрудника эвакогоспиталя с подписью и биографической справкой.'
                  : 'По выбранному фильтру или поисковому запросу записей не найдено.'}
              </p>
              <button
                type="button"
                className="medics-btn medics-btn--primary"
                onClick={openCreateForm}
              >
                Загрузить первую фотографию
              </button>
            </div>
          ) : (
            <div className="medics-grid">
              {filteredRecords.map((rec) => (
                <article key={rec.id} className="medic-card">
                  <button
                    type="button"
                    className="medic-card__photo-btn"
                    onClick={() => setActiveRecord(rec)}
                    title="Открыть фотографию и полную биографию"
                  >
                    <img
                      src={rec.imageDataUrl}
                      alt={rec.photoCaption || rec.fullName}
                      className="medic-card__photo"
                    />
                  </button>
                  <div className="medic-card__body">
                    <div className="medic-card__badges">
                      <span className="medic-card__scope">{SCOPE_LABELS[rec.hospitalId]}</span>
                      {rec.yearsOrDate && (
                        <span className="medic-card__date">{rec.yearsOrDate}</span>
                      )}
                    </div>
                    <h3 className="medic-card__name">{rec.fullName}</h3>
                    {rec.roleOrRank && <div className="medic-card__role">{rec.roleOrRank}</div>}
                    {rec.photoCaption && (
                      <div className="medic-card__caption">{rec.photoCaption}</div>
                    )}
                    {rec.biography && (
                      <p className="medic-card__bio-preview">{rec.biography}</p>
                    )}
                    <div className="medic-card__source">Источник: {rec.source}</div>

                    <div className="medic-card__actions">
                      <button
                        type="button"
                        className="medics-btn medics-btn--small medics-btn--primary"
                        onClick={() => setActiveRecord(rec)}
                      >
                        Открыть биографию
                      </button>
                      {rec.origin === 'local_browser' && (
                        <>
                          <button
                            type="button"
                            className="medics-btn medics-btn--small"
                            onClick={() => openEditForm(rec)}
                          >
                            Изменить
                          </button>
                          <button
                            type="button"
                            className="medics-btn medics-btn--small medics-btn--danger"
                            onClick={() => handleDelete(rec)}
                          >
                            Удалить
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <aside className="medics-reference" aria-label="Справочный список медиков из документа">
          <h3 className="medics-reference__title">
            Медики, упомянутые в архивном документе
          </h3>
          <p className="medics-reference__hint">
            Дословные сведения о руководящем и врачебном составе (без вымышленных биографий).
          </p>
          <ul className="medics-reference__list">
            {allHospitals.map((h) => (
              <li key={h.id} className="medics-reference__item">
                <div className="medics-reference__head">
                  <strong>{h.name}</strong>
                  <button
                    type="button"
                    className="medics-reference__link"
                    onClick={() => onOpenHospitalOnMap(h.id)}
                  >
                    К объекту →
                  </button>
                </div>
                <div className="medics-reference__staff">
                  {h.historical.staff || 'Информация уточняется'}
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {isFormOpen && (
        <div className="medics-modal-backdrop" role="dialog" aria-modal="true" aria-label="Форма загрузки фотографии и биографии">
          <form className="medics-modal medics-form" onSubmit={handleSubmit}>
            <div className="medics-modal__header">
              <h3>{draft.id ? 'Редактировать запись медика' : 'Загрузить фото и биографию'}</h3>
              <button
                type="button"
                className="medics-modal__close"
                onClick={() => setIsFormOpen(false)}
                aria-label="Закрыть окно"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="medics-form__error" role="alert">
                {formError}
              </div>
            )}

            <div className="medics-form__grid">
              <label className="medics-field">
                <span>Госпиталь</span>
                <select
                  value={draft.hospitalId}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, hospitalId: e.target.value as MedicHospitalScope }))
                  }
                >
                  {Object.entries(SCOPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="medics-field">
                <span>Годы жизни или дата снимка</span>
                <input
                  type="text"
                  placeholder="Например: 1905–1978 или 1942 г."
                  value={draft.yearsOrDate}
                  onChange={(e) => setDraft((p) => ({ ...p, yearsOrDate: e.target.value }))}
                />
              </label>
            </div>

            <label className="medics-field">
              <span>Фотография *</span>
              <input type="file" accept="image/*" onChange={handlePhotoFileChange} />
            </label>

            {draft.imageDataUrl && (
              <div className="medics-form__preview">
                <img src={draft.imageDataUrl} alt="Предпросмотр загружаемого фото" />
                <span>{draft.fileName}</span>
              </div>
            )}

            <label className="medics-field">
              <span>ФИО медика / заголовок фотографии *</span>
              <input
                type="text"
                required
                placeholder="Например: Мокроусов М. Ф."
                value={draft.fullName}
                onChange={(e) => setDraft((p) => ({ ...p, fullName: e.target.value }))}
              />
            </label>

            <label className="medics-field">
              <span>Должность, специальность или звание</span>
              <input
                type="text"
                placeholder="Например: Начальник эвакогоспиталя, хирург"
                value={draft.roleOrRank}
                onChange={(e) => setDraft((p) => ({ ...p, roleOrRank: e.target.value }))}
              />
            </label>

            <label className="medics-field">
              <span>Подпись к фотографии</span>
              <input
                type="text"
                placeholder="Краткая подпись под снимком"
                value={draft.photoCaption}
                onChange={(e) => setDraft((p) => ({ ...p, photoCaption: e.target.value }))}
              />
            </label>

            <label className="medics-field">
              <span>Биография и сведения о деятельности *</span>
              <textarea
                rows={5}
                placeholder="Биографические сведения, место службы, вклад в работу госпиталя…"
                value={draft.biography}
                onChange={(e) => setDraft((p) => ({ ...p, biography: e.target.value }))}
              />
            </label>

            <label className="medics-field">
              <span>Источник / архивный шифр</span>
              <input
                type="text"
                value={draft.source}
                onChange={(e) => setDraft((p) => ({ ...p, source: e.target.value }))}
              />
            </label>

            <div className="medics-modal__footer">
              <button
                type="button"
                className="medics-btn"
                onClick={() => setIsFormOpen(false)}
              >
                Отмена
              </button>
              <button
                type="submit"
                className="medics-btn medics-btn--primary"
                disabled={isSaving}
              >
                {isSaving ? 'Сохранение…' : draft.id ? 'Сохранить изменения' : 'Сохранить фото и биографию'}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeRecord && (
        <div className="medics-modal-backdrop" role="dialog" aria-modal="true" aria-label={activeRecord.fullName}>
          <div className="medics-modal medics-reader">
            <div className="medics-modal__header">
              <div>
                <div className="medics-reader__scope">
                  {SCOPE_LABELS[activeRecord.hospitalId]}
                  {activeRecord.yearsOrDate ? ` • ${activeRecord.yearsOrDate}` : ''}
                </div>
                <h3>{activeRecord.fullName}</h3>
              </div>
              <button
                type="button"
                className="medics-modal__close"
                onClick={() => setActiveRecord(null)}
                aria-label="Закрыть биографию"
              >
                ✕
              </button>
            </div>

            <div className="medics-reader__body">
              <figure className="medics-reader__figure">
                <img
                  src={activeRecord.imageDataUrl}
                  alt={activeRecord.photoCaption || activeRecord.fullName}
                />
                {activeRecord.photoCaption && (
                  <figcaption>{activeRecord.photoCaption}</figcaption>
                )}
              </figure>

              <div className="medics-reader__text">
                {activeRecord.roleOrRank && (
                  <div className="medics-reader__role">{activeRecord.roleOrRank}</div>
                )}
                {activeRecord.biography ? (
                  <p className="medics-reader__bio">{activeRecord.biography}</p>
                ) : (
                  <p className="medics-reader__bio medics-reader__bio--muted">
                    Текст биографии не добавлен.
                  </p>
                )}
                <div className="medics-reader__source">
                  Источник: {activeRecord.source}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
