import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  GitCompareArrows,
  History,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ProjectBundle,
  TreeVersion,
  TreeVersionApprovalStatus,
} from '../../types/models';
import { diffTreeSnapshots } from '../../utils/treeGeneratorValidator';
import { ConfirmModal } from '../common/ConfirmModal';

interface VersionComparisonPanelProps {
  bundle: ProjectBundle;
  versions: TreeVersion[];
  onCreateSnapshot: (params: {
    versionLabel: string;
    changeSummary: string;
    approvalStatus: TreeVersionApprovalStatus;
    approvedBy: string;
  }) => Promise<void>;
  onUpdateVersionMeta: (version: TreeVersion) => Promise<void>;
  onRestoreVersion: (version: TreeVersion) => Promise<void>;
  onDeleteVersion: (versionId: string) => Promise<void>;
}

const APPROVAL_STYLES: Record<TreeVersionApprovalStatus, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: 'bg-slate-100 text-slate-700 border-slate-300' },
  disetujui: { label: 'Disetujui', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  arsip: { label: 'Arsip', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
};

export function VersionComparisonPanel({
  bundle,
  versions,
  onCreateSnapshot,
  onUpdateVersionMeta,
  onRestoreVersion,
  onDeleteVersion,
}: VersionComparisonPanelProps) {
  const [baseId, setBaseId] = useState<string>('official');
  const [targetId, setTargetId] = useState<string>(versions[0]?.id ?? 'official');

  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [snapshotSummary, setSnapshotSummary] = useState('');
  const [snapshotStatus, setSnapshotStatus] = useState<TreeVersionApprovalStatus>('draft');
  const [snapshotApprover, setSnapshotApprover] = useState(bundle.organization.headOfAgency || '');
  const [savingSnap, setSavingSnap] = useState(false);

  const [restoreTarget, setRestoreTarget] = useState<TreeVersion | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TreeVersion | null>(null);

  const resolveSnapshot = (id: string) => {
    if (id === 'official') {
      return {
        label: `Pohon Kinerja Resmi Saat Ini (${bundle.nodes.length} simpul)`,
        snapshot: {
          nodes: bundle.nodes,
          relations: bundle.relations,
          indicators: bundle.indicators,
          targets: bundle.targets,
        },
      };
    }
    const v = versions.find((ver) => ver.id === id);
    if (!v) return null;
    return {
      label: `v${v.versionNumber} · ${v.versionLabel}`,
      snapshot: v.snapshot,
    };
  };

  const baseResolved = resolveSnapshot(baseId);
  const targetResolved = resolveSnapshot(targetId);

  const diff = useMemo(() => {
    if (!baseResolved || !targetResolved) return null;
    return diffTreeSnapshots(baseResolved.snapshot, targetResolved.snapshot);
  }, [baseResolved, targetResolved]);

  const handleSaveManualSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSnap(true);
    try {
      await onCreateSnapshot({
        versionLabel: snapshotLabel.trim() || `Snapshot Pohon (${new Date().toLocaleDateString('id-ID')})`,
        changeSummary:
          snapshotSummary.trim() ||
          `Menyimpan kondisi Pohon Kinerja (${bundle.nodes.length} simpul, ${bundle.relations.length} relasi).`,
        approvalStatus: snapshotStatus,
        approvedBy: snapshotApprover.trim(),
      });
      setSnapshotLabel('');
      setSnapshotSummary('');
    } finally {
      setSavingSnap(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Create Snapshot Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Camera className="w-4 h-4 text-[#0F2547]" />
          <h3 className="text-sm font-bold text-slate-900">
            Simpan Versi Pohon Kinerja Saat Ini
          </h3>
        </div>
        <form onSubmit={handleSaveManualSnapshot} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Label Versi
            </label>
            <input
              type="text"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="Mis. Rancangan Awal Renstra 2025"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Ringkasan Perubahan
            </label>
            <input
              type="text"
              value={snapshotSummary}
              onChange={(e) => setSnapshotSummary(e.target.value)}
              placeholder="Catatan perubahan atau dasar penyusunan..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Status Persetujuan
            </label>
            <select
              value={snapshotStatus}
              onChange={(e) => setSnapshotStatus(e.target.value as TreeVersionApprovalStatus)}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="draft">Draft</option>
              <option value="disetujui">Disetujui</option>
              <option value="arsip">Arsip</option>
            </select>
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={savingSnap}
              className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              {savingSnap ? 'Menyimpan...' : 'Simpan Versi'}
            </button>
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Penyetuju / Verifikator
            </label>
            <input
              type="text"
              value={snapshotApprover}
              onChange={(e) => setSnapshotApprover(e.target.value)}
              placeholder="Nama pejabat/tim penyusun..."
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </div>

      {/* Compare Two Versions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="w-4 h-4 text-[#0F2547]" />
            <h3 className="text-sm font-bold text-slate-900">
              Bandingkan Versi Pohon Kinerja
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={baseId}
              onChange={(e) => setBaseId(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white max-w-[240px]"
            >
              <option value="official">Pohon Resmi Saat Ini</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.versionNumber} · {v.versionLabel}
                </option>
              ))}
            </select>
            <span className="text-slate-400 font-semibold">vs</span>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white max-w-[240px]"
            >
              <option value="official">Pohon Resmi Saat Ini</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.versionNumber} · {v.versionLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {diff ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                <p className="text-emerald-700 font-medium">Simpul Ditambah</p>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                  +{diff.addedNodes.length}
                </p>
              </div>
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-red-700 font-medium">Simpul Dihapus</p>
                <p className="text-xl font-bold font-mono tabular-nums text-red-900 mt-0.5">
                  -{diff.removedNodes.length}
                </p>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-amber-800 font-medium">Simpul Diubah</p>
                <p className="text-xl font-bold font-mono tabular-nums text-amber-900 mt-0.5">
                  {diff.modifiedNodes.length}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-slate-600 font-medium">Relasi +/-</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  +{diff.addedRelations.length} / -{diff.removedRelations.length}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-slate-600 font-medium">Indikator +/-</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  +{diff.addedIndicators.length} / -{diff.removedIndicators.length}
                </p>
              </div>
            </div>

            {diff.addedNodes.length === 0 &&
            diff.removedNodes.length === 0 &&
            diff.modifiedNodes.length === 0 &&
            diff.addedRelations.length === 0 &&
            diff.removedRelations.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                Tidak ada perbedaan struktur simpul atau relasi di antara kedua versi yang dipilih.
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                  <p className="font-semibold text-emerald-800">
                    Simpul Baru ({diff.addedNodes.length})
                  </p>
                  {diff.addedNodes.length === 0 ? (
                    <p className="text-slate-400">Tidak ada.</p>
                  ) : (
                    <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                      {diff.addedNodes.map((n) => (
                        <li key={n.id} className="p-2 bg-emerald-50/70 rounded border border-emerald-100">
                          <span className="font-mono text-[10px] text-emerald-700">L{n.level}</span>{' '}
                          <span className="font-medium text-slate-900">{n.title}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                  <p className="font-semibold text-amber-800">
                    Simpul Dimodifikasi ({diff.modifiedNodes.length})
                  </p>
                  {diff.modifiedNodes.length === 0 ? (
                    <p className="text-slate-400">Tidak ada.</p>
                  ) : (
                    <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                      {diff.modifiedNodes.map((m) => (
                        <li key={m.id} className="p-2 bg-amber-50/70 rounded border border-amber-100 space-y-1">
                          <p className="font-medium text-slate-900">{m.after.title}</p>
                          <p className="text-[11px] text-amber-800">{m.changes.join(' · ')}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                  <p className="font-semibold text-red-800">
                    Simpul Dihapus ({diff.removedNodes.length})
                  </p>
                  {diff.removedNodes.length === 0 ? (
                    <p className="text-slate-400">Tidak ada.</p>
                  ) : (
                    <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                      {diff.removedNodes.map((n) => (
                        <li key={n.id} className="p-2 bg-red-50/70 rounded border border-red-100">
                          <span className="font-mono text-[10px] text-red-700">L{n.level}</span>{' '}
                          <span className="font-medium text-slate-900">{n.title}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Pilih dua versi untuk membandingkan.</p>
        )}
      </div>

      {/* Saved Versions List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0F2547]" />
            <h3 className="text-sm font-bold text-slate-900">
              Riwayat Versi Tersimpan ({versions.length})
            </h3>
          </div>
        </div>

        {versions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Belum ada versi tersimpan. Simpan snapshot di atas atau terapkan hasil AI Generator
            untuk mencatat versi secara otomatis.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {versions.map((ver) => {
              const badge = APPROVAL_STYLES[ver.approvalStatus];
              return (
                <div
                  key={ver.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold font-mono text-[#0F2547]">
                        v{ver.versionNumber}
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        {ver.versionLabel}
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${badge.tone}`}>
                        {badge.label}
                      </span>
                      <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {new Date(ver.createdAt).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{ver.changeSummary}</p>
                    <p className="text-[11px] text-slate-500">
                      {ver.snapshot.nodes.length} simpul · {ver.snapshot.relations.length} relasi ·{' '}
                      {ver.snapshot.indicators.length} indikator
                      {ver.approvedBy ? ` · Penyetuju: ${ver.approvedBy}` : ''}
                      {ver.sourceDocuments.length > 0
                        ? ` · Sumber: ${ver.sourceDocuments.map((d) => d.documentName).join(', ')}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <select
                      value={ver.approvalStatus}
                      onChange={(e) =>
                        onUpdateVersionMeta({
                          ...ver,
                          approvalStatus: e.target.value as TreeVersionApprovalStatus,
                        })
                      }
                      className="px-2 py-1.5 text-[11px] border border-slate-300 rounded-lg bg-white"
                      aria-label={`Ubah status versi ${ver.versionNumber}`}
                    >
                      <option value="draft">Draft</option>
                      <option value="disetujui">Disetujui</option>
                      <option value="arsip">Arsip</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setTargetId(ver.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Pilih Banding</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestoreTarget(ver)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2547] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Pulihkan Versi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ver)}
                      className="p-1.5 text-slate-500 hover:text-red-600 border border-slate-200 rounded-lg hover:bg-red-50"
                      title="Hapus versi"
                      aria-label="Hapus versi"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(restoreTarget)}
        variant="primary"
        title={`Pulihkan Versi v${restoreTarget?.versionNumber ?? ''}?`}
        description="Pohon Kinerja resmi saat ini akan dicadangkan otomatis ke versi baru sebelum dipulihkan ke snapshot versi yang Anda pilih."
        confirmLabel="Ya, Cadangkan & Pulihkan"
        onCancel={() => setRestoreTarget(null)}
        onConfirm={async () => {
          if (!restoreTarget) return;
          const target = restoreTarget;
          setRestoreTarget(null);
          await onRestoreVersion(target);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        title={`Hapus Versi v${deleteTarget?.versionNumber ?? ''}?`}
        description="Versi yang dihapus tidak dapat dikembalikan, namun Pohon Kinerja resmi saat ini tidak terpengaruh."
        confirmLabel="Hapus Versi"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await onDeleteVersion(target.id);
        }}
      />
    </div>
  );
}
