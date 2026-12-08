import { useEffect, useState } from 'react';
import { Database, Info, RotateCcw, Save, Trash2 } from 'lucide-react';
import { cloneDefaultLevelConfigs } from '../../constants/defaultLevels';
import {
  LevelConfig,
  PerformanceLevelNumber,
  Project,
} from '../../types/models';
import { ConfirmModal } from '../common/ConfirmModal';

interface SettingsViewProps {
  activeProject: Project | null;
  onSaveProjectLevels: (levelConfigs: LevelConfig[]) => Promise<void>;
  onRestoreDemo: () => Promise<void>;
  onClearAllStorage: () => Promise<void>;
}

export function SettingsView({
  activeProject,
  onSaveProjectLevels,
  onRestoreDemo,
  onClearAllStorage,
}: SettingsViewProps) {
  const [levels, setLevels] = useState<LevelConfig[]>(
    activeProject?.levelConfigs ?? cloneDefaultLevelConfigs()
  );
  const [saving, setSaving] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    setLevels(activeProject?.levelConfigs ?? cloneDefaultLevelConfigs());
  }, [activeProject]);

  const updateLevelField = <K extends keyof LevelConfig>(
    levelNum: PerformanceLevelNumber,
    field: K,
    value: LevelConfig[K]
  ) => {
    setLevels((prev) =>
      prev.map((item) => (item.level === levelNum ? { ...item, [field]: value } : item))
    );
  };

  const toggleAllowedParent = (
    childLevel: PerformanceLevelNumber,
    parentLevel: PerformanceLevelNumber
  ) => {
    setLevels((prev) =>
      prev.map((item) => {
        if (item.level !== childLevel) return item;
        const exists = item.allowedParentLevels.includes(parentLevel);
        const nextParents = exists
          ? item.allowedParentLevels.filter((p) => p !== parentLevel)
          : [...item.allowedParentLevels, parentLevel].sort((a, b) => a - b);
        return { ...item, allowedParentLevels: nextParents };
      })
    );
  };

  const handleSaveLevels = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    setSaving(true);
    try {
      await onSaveProjectLevels(levels);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Pengaturan Arsitektur 5 Level & Penyimpanan
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Konfigurasikan label, warna, penjelasan, jenis penanggung jawab, dan aturan induk pada lima tingkatan kinerja.
        </p>
      </div>

      {/* Methodology Validation Notice */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
        <Info className="w-4 h-4 text-[#0F2547] shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 leading-relaxed">
          <span className="font-semibold text-slate-900">
            Catatan Referensi & Validasi Pedoman:
          </span>{' '}
          Pemetaan lima level kinerja ini mengadopsi struktur dan konsep cascading dari
          referensi JAPATI sebagai produk mandiri (bukan produk maupun integrasi resmi
          Pemerintah Provinsi Jawa Barat). Pengisian nama jabatan tidak dikunci dan setiap
          pemetaan tetap perlu divalidasi terhadap pedoman SAKIP, SOTK, dan regulasi
          perencanaan yang berlaku di instansi Anda.
        </div>
      </div>

      {/* 5 Level Configurator */}
      <form
        onSubmit={handleSaveLevels}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Konfigurasi Lima Tingkatan Kinerja
            </h3>
            <p className="text-xs text-slate-500">
              {activeProject
                ? `Berlaku untuk proyek aktif: ${activeProject.name}`
                : 'Pilih proyek terlebih dahulu untuk menyimpan penyesuaian level.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLevels(cloneDefaultLevelConfigs())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default 5 Level</span>
            </button>
            <button
              type="submit"
              disabled={!activeProject || saving}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Konfigurasi'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {levels.map((cfg) => (
            <div
              key={cfg.level}
              className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-2 flex items-center gap-2">
                  <span
                    className="w-6 h-6 rounded flex items-center justify-center font-mono text-xs font-bold border border-black/10 shrink-0"
                    style={{ backgroundColor: cfg.color, color: cfg.textColor }}
                  >
                    L{cfg.level}
                  </span>
                  <input
                    type="text"
                    value={cfg.label}
                    onChange={(e) => updateLevelField(cfg.level, 'label', e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Jenis Kinerja / Outcome
                  </label>
                  <input
                    type="text"
                    value={cfg.outcomeCategory}
                    onChange={(e) =>
                      updateLevelField(cfg.level, 'outcomeCategory', e.target.value)
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Referensi Jenis Penanggung Jawab (Fleksibel)
                  </label>
                  <input
                    type="text"
                    value={cfg.responsibleRoleHint}
                    onChange={(e) =>
                      updateLevelField(cfg.level, 'responsibleRoleHint', e.target.value)
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-3 flex items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Warna Header & Teks
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={cfg.color}
                        onChange={(e) =>
                          updateLevelField(cfg.level, 'color', e.target.value)
                        }
                        className="w-8 h-7 p-0.5 bg-white border border-slate-300 rounded cursor-pointer"
                      />
                      <input
                        type="text"
                        value={cfg.color}
                        onChange={(e) =>
                          updateLevelField(cfg.level, 'color', e.target.value)
                        }
                        className="w-20 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                      <select
                        value={cfg.textColor}
                        onChange={(e) =>
                          updateLevelField(cfg.level, 'textColor', e.target.value)
                        }
                        className="px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                        title="Warna teks di atas header"
                      >
                        <option value="#FFFFFF">Teks Putih</option>
                        <option value="#0F172A">Teks Gelap</option>
                        <option value="#1E293B">Teks Slate</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                    Penjelasan Tingkat Kinerja
                  </label>
                  <input
                    type="text"
                    value={cfg.description}
                    onChange={(e) =>
                      updateLevelField(cfg.level, 'description', e.target.value)
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                    Induk Hierarkis Default (untuk Validasi)
                  </label>
                  {cfg.level === 1 ? (
                    <p className="text-[11px] text-slate-500 py-1">Level puncak (root)</p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {([1, 2, 3, 4] as PerformanceLevelNumber[])
                        .filter((p) => p < cfg.level)
                        .map((p) => (
                          <label
                            key={p}
                            className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={cfg.allowedParentLevels.includes(p)}
                              onChange={() => toggleAllowedParent(cfg.level, p)}
                              className="rounded border-slate-300"
                            />
                            <span className="font-mono">L{p}</span>
                          </label>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </form>

      {/* Repository & Demo Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-[#0F2547] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Penyimpanan Lokal Browser & Data Contoh
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Tahap pertama menggunakan IndexedDB persisten di browser melalui abstraksi{' '}
              <span className="font-mono">IProjectRepository</span> agar nantinya siap
              beralih ke database Supabase PostgreSQL tanpa mengubah editor.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onRestoreDemo}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Muat Ulang Proyek Contoh (DATA ILUSTRATIF)</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Bersihkan Seluruh Penyimpanan Browser</span>
          </button>
        </div>
      </div>

      <ConfirmModal
        open={confirmClearOpen}
        title="Hapus Seluruh Data di Browser?"
        description="Seluruh proyek, simpul pohon kinerja, indikator, dan data cascading yang tersimpan di browser ini akan dihapus permanen. Pastikan Anda sudah membuat backup JSON terlebih dahulu."
        confirmLabel="Ya, Bersihkan Semua"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={async () => {
          await onClearAllStorage();
          setConfirmClearOpen(false);
        }}
      />
    </div>
  );
}
