import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import {
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Upload,
} from 'lucide-react';
import { getLevelConfig } from '../../constants/defaultLevels';
import { PosterOutputType, ProjectBundle } from '../../types/models';
import {
  resolveNodeIndicatorRows,
  resolveNodeNomenclature,
} from '../../utils/cascadingMapper';
import {
  exportFlowViewportToPng,
  exportProjectToExcel,
  exportProjectToPdf,
  exportProjectToPosterPdf,
} from '../../utils/exportTools';
import {
  PerformanceFlowNode,
  PerformanceNodeCard,
} from '../tree/PerformanceNodeCard';
import { RelationEdge, RelationFlowEdge } from '../tree/RelationEdge';

interface ReportsExportViewProps {
  bundle: ProjectBundle | null;
  onExportJson: (projectId: string) => Promise<string>;
  onImportJson: (jsonString: string) => Promise<void>;
  onSaveBundle?: (bundle: ProjectBundle) => Promise<void>;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    message?: string
  ) => void;
}

const nodeTypes = { performanceNode: PerformanceNodeCard };
const edgeTypes = { relationEdge: RelationEdge };

function PreviewFlowExportCanvas({
  bundle,
  wrapperRef,
  displayStyle,
}: {
  bundle: ProjectBundle;
  wrapperRef: React.RefObject<HTMLDivElement | null>;
  displayStyle: 'modern' | 'solid_poster' | 'solid_cascading';
}) {
  const flowNodes: PerformanceFlowNode[] = useMemo(
    () =>
      bundle.nodes.map((node) => {
        const cfg = getLevelConfig(bundle.project.levelConfigs, node.level);
        const resolvedIndicators = resolveNodeIndicatorRows(
          node,
          bundle.indicators,
          bundle.targets,
          bundle.project.startYear
        );
        const resolvedNom = resolveNodeNomenclature(node, bundle.cascading);
        const primaryInd = resolvedIndicators[0];
        return {
          id: node.id,
          type: 'performanceNode',
          position: node.position,
          data: {
            node,
            levelConfig: cfg,
            primaryIndicatorName: primaryInd?.name ?? '',
            primaryIndicatorUnit: primaryInd?.unit ?? '',
            allIndicators: resolvedIndicators,
            nomenclatureName: resolvedNom,
            displayStyle,
            childCount: 0,
            parentCount: 0,
            isHighlighted: false,
            isDimmed: false,
            onOpenDetail: () => {},
            onToggleCollapse: () => {},
            onDuplicateNode: () => {},
          },
        };
      }),
    [bundle, displayStyle]
  );

  const flowEdges: RelationFlowEdge[] = useMemo(
    () =>
      bundle.relations.map((rel) => ({
        id: rel.id,
        source: rel.sourceNodeId,
        target: rel.targetNodeId,
        type: 'relationEdge',
        data: {
          relation: rel,
          onSelectEdge: () => {},
        },
      })),
    [bundle.relations]
  );

  return (
    <div
      ref={wrapperRef}
      className="w-full h-[380px] bg-slate-50 border border-slate-200 rounded-xl overflow-hidden"
    >
      <ReactFlowProvider>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.14 }}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#cbd5e1" />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}

export function ReportsExportView({
  bundle,
  onExportJson,
  onImportJson,
  onSaveBundle,
  onNotify,
}: ReportsExportViewProps) {
  const previewRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [previewStyle, setPreviewStyle] = useState<
    'modern' | 'solid_poster' | 'solid_cascading'
  >(bundle?.project.cardDisplayStyle ?? 'solid_poster');
  const [sigCityDate, setSigCityDate] = useState(
    bundle?.project.posterSignatory?.cityDate ??
      (bundle ? `${bundle.organization.regionName}, 8 Januari ${bundle.project.startYear}` : '')
  );
  const [sigRole, setSigRole] = useState(
    bundle?.project.posterSignatory?.roleTitle ??
      (bundle ? `KEPALA ${bundle.organization.name.toUpperCase()}` : '')
  );
  const [sigName, setSigName] = useState(
    bundle?.project.posterSignatory?.signerName ?? bundle?.organization.headOfAgency ?? ''
  );
  const [sigNip, setSigNip] = useState(
    bundle?.project.posterSignatory?.signerNip ?? bundle?.organization.headNip ?? ''
  );

  const activeProjectId = bundle?.project.id ?? null;
  useEffect(() => {
    if (!bundle) {
      setPreviewStyle('solid_poster');
      setSigCityDate('');
      setSigRole('');
      setSigName('');
      setSigNip('');
      return;
    }
    setPreviewStyle(bundle.project.cardDisplayStyle ?? 'solid_poster');
    setSigCityDate(
      bundle.project.posterSignatory?.cityDate ??
        `${bundle.organization.regionName}, 8 Januari ${bundle.project.startYear}`
    );
    setSigRole(
      bundle.project.posterSignatory?.roleTitle ??
        `KEPALA ${bundle.organization.name.toUpperCase()}`
    );
    setSigName(
      bundle.project.posterSignatory?.signerName ?? bundle.organization.headOfAgency ?? ''
    );
    setSigNip(
      bundle.project.posterSignatory?.signerNip ?? bundle.organization.headNip ?? ''
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  const handleExportPng = async () => {
    if (!bundle || !previewRef.current) return;
    setBusyAction('png');
    try {
      await exportFlowViewportToPng(previewRef.current, bundle.project.name);
      onNotify('success', 'Diagram PNG resolusi tinggi berhasil diunduh');
    } catch {
      onNotify('error', 'Gagal mengekspor PNG diagram');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportPdf = (format: 'a3' | 'a4') => {
    if (!bundle) return;
    setBusyAction(format);
    try {
      exportProjectToPdf(bundle, format);
      onNotify('success', `Dokumen PDF ${format.toUpperCase()} Landscape berhasil diunduh`);
    } catch {
      onNotify('error', `Gagal membuat file PDF ${format.toUpperCase()}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportPosterPdf = (outputType: PosterOutputType) => {
    if (!bundle) return;
    setBusyAction(`poster-${outputType}`);
    try {
      exportProjectToPosterPdf(
        {
          ...bundle,
          project: {
            ...bundle.project,
            posterSignatory: {
              cityDate: sigCityDate,
              roleTitle: sigRole,
              signerName: sigName,
              signerNip: sigNip,
            },
          },
        },
        outputType
      );
      onNotify(
        'success',
        outputType === 'cascading'
          ? 'PDF Poster Cascading 1 Halaman berhasil diunduh'
          : 'PDF Poster Pohon Kinerja 1 Halaman berhasil diunduh'
      );
    } catch {
      onNotify('error', 'Gagal membuat file PDF Poster');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSignatory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !onSaveBundle) return;
    await onSaveBundle({
      ...bundle,
      project: {
        ...bundle.project,
        cardDisplayStyle: previewStyle,
        posterSignatory: {
          cityDate: sigCityDate.trim(),
          roleTitle: sigRole.trim(),
          signerName: sigName.trim(),
          signerNip: sigNip.trim(),
        },
      },
    });
    onNotify('success', 'Pengaturan kop & penandatangan poster disimpan');
  };

  const handleExportExcel = () => {
    if (!bundle) return;
    setBusyAction('xlsx');
    try {
      exportProjectToExcel(bundle);
      onNotify('success', 'Workbook Excel (.xlsx) berhasil diunduh');
    } catch {
      onNotify('error', 'Gagal membuat file Excel');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadJson = async () => {
    if (!bundle) return;
    setBusyAction('json-out');
    try {
      const jsonStr = await onExportJson(bundle.project.id);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-pohon-kinerja-${bundle.project.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Backup JSON proyek berhasil diunduh');
    } catch {
      onNotify('error', 'Gagal mengekspor backup JSON');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction('json-in');
    try {
      const text = await file.text();
      await onImportJson(text);
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengimpor JSON',
        err instanceof Error ? err.message : 'Pastikan berkas JSON valid.'
      );
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Laporan, Cetak & Export Data</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Unduh diagram Pohon Kinerja dalam format PNG resolusi tinggi, PDF cetak A3/A4 tanpa pemotongan teks, Excel terstruktur, serta cadangan proyek JSON.
        </p>
      </div>

      {/* Import JSON Backup Card (Always Available) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Pulihkan / Impor Proyek dari JSON
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Muat ulang berkas cadangan <span className="font-mono">.json</span> untuk memulihkan proyek atau memindahkan data antarperangkat.
          </p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            disabled={busyAction === 'json-in'}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>{busyAction === 'json-in' ? 'Mengimpor...' : 'Import File JSON'}</span>
          </button>
        </div>
      </div>

      {!bundle ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">Belum ada proyek aktif</p>
          <p className="text-xs text-slate-500 mt-1">
            Pilih proyek atau impor berkas JSON di atas untuk mengakses fitur ekspor laporan.
          </p>
        </div>
      ) : (
        <>
          {/* Live Export Preview Canvas */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pratinjau Diagram Pohon Kinerja ({bundle.project.name})
                </h3>
                <p className="text-xs text-slate-500">
                  {bundle.nodes.length} simpul · {bundle.relations.length} relasi ·{' '}
                  {bundle.indicators.length} indikator
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setPreviewStyle('solid_poster')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      previewStyle === 'solid_poster'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Pohon Kinerja
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewStyle('solid_cascading')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      previewStyle === 'solid_cascading'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Cascading
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewStyle('modern')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      previewStyle === 'modern'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Kartu Modern
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busyAction === 'png'}
                  onClick={handleExportPng}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg whitespace-nowrap shrink-0"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>{busyAction === 'png' ? 'Merender...' : 'Download PNG Resolusi Tinggi'}</span>
                </button>
              </div>
            </div>
            <PreviewFlowExportCanvas
              bundle={bundle}
              wrapperRef={previewRef}
              displayStyle={previewStyle}
            />
          </div>

          {/* Poster Signatory Configuration */}
          <form
            onSubmit={handleSaveSignatory}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Blok Penandatangan Poster PDF (Kanan Bawah)
                </h3>
                <p className="text-xs text-slate-500">
                  Mengisi tempat/tanggal, jabatan kepala perangkat daerah, nama, dan NIP pada PDF Poster 1 halaman.
                </p>
              </div>
              {onSaveBundle && (
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                >
                  Simpan Pengaturan Poster
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tempat &amp; Tanggal
                </label>
                <input
                  type="text"
                  value={sigCityDate}
                  onChange={(e) => setSigCityDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Jabatan Penandatangan
                </label>
                <input
                  type="text"
                  value={sigRole}
                  onChange={(e) => setSigRole(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Lengkap &amp; Gelar
                </label>
                <input
                  type="text"
                  value={sigName}
                  onChange={(e) => setSigName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  NIP
                </label>
                <input
                  type="text"
                  value={sigNip}
                  onChange={(e) => setSigNip(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
          </form>

          {/* Export Format Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <FileText className="w-5 h-5 text-emerald-700" />
                <h4 className="text-sm font-bold text-slate-900">
                  PDF Poster Pohon Kinerja (1 Hal.)
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Keluaran pertama: kotak warna penuh 5 level berisi rumusan hasil, seluruh indikator, pengampu, tumpukan Level 5, Cross Cut, dan blok tanda tangan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExportPosterPdf('pohon_kinerja')}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF Pohon Kinerja</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <FileText className="w-5 h-5 text-sky-700" />
                <h4 className="text-sm font-bold text-slate-900">
                  PDF Poster Cascading (1 Hal.)
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Keluaran kedua: format resmi RPJMD, Renstra PD, Sasaran &amp; Nama Program/Kegiatan/Sub Kegiatan, Indikator + Target, Pengampu, dan Cross Cut.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExportPosterPdf('cascading')}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF Cascading</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <FileText className="w-5 h-5 text-[#0F2547]" />
                <h4 className="text-sm font-bold text-slate-900">PDF A3 Landscape</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Format cetak A3 beserta lampiran tabel rincian lengkap di halaman berikutnya.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExportPdf('a3')}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF A3</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <FileText className="w-5 h-5 text-blue-700" />
                <h4 className="text-sm font-bold text-slate-900">PDF A4 Landscape</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Cocok untuk lampiran dokumen rapat, dokumen Renstra/Renja, dan pencetakan standar kantor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExportPdf('a4')}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF A4</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
                <h4 className="text-sm font-bold text-slate-900">Workbook Excel (.xlsx)</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Mengekspor 6 lembar kerja: Ringkasan, Simpul Kinerja, Relasi, Kamus Indikator & Target, Cascading, dan Validasi.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <FileCode2 className="w-5 h-5 text-slate-700" />
                <h4 className="text-sm font-bold text-slate-900">Backup Proyek JSON</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Cadangan penuh struktur data, koordinat kanvas, indikator, dan catatan reviu validasi.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          {/* Audit Log + Phase 2 Roadmap */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Riwayat Perubahan Proyek</h3>
              {bundle.auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada catatan aktivitas.</p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
                  {bundle.auditLogs.slice(0, 15).map((log) => (
                    <li key={log.id} className="py-2 flex items-start justify-between gap-3">
                      <span className="text-slate-800">{log.summary}</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        {new Date(log.timestamp).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-slate-100 border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-slate-900">
                <Layers className="w-4 h-4 text-[#0F2547]" />
                <h3 className="text-sm font-bold">Arsitektur Siap Fase Pengembangan Berikutnya</h3>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Lapisan model data dan repositori telah dipisahkan dari editor untuk mendukung penambahan fitur fase lanjutan tanpa perombakan antarmuka:
              </p>
              <ul className="text-xs text-slate-600 space-y-1 list-disc pl-4">
                <li>Unggah & ekstraksi tabel/narasi dokumen PDF, DOCX, dan XLSX.</li>
                <li>Pembacaan IKU, Renstra, Renja, Perjanjian Kinerja & analisis keselarasan via backend Gemini API.</li>
                <li>Penyusunan draf pohon kinerja & cascading otomatis serta modul Rencana Aksi & Realisasi.</li>
                <li>Migrasi repositori dari IndexedDB ke Supabase PostgreSQL melalui antarmuka <span className="font-mono">IProjectRepository</span>.</li>
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
