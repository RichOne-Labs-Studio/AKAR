import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import {
  AnnualTarget,
  CascadingEntry,
  ExtractedPerformanceInfo,
  Indicator,
  LinkedPhase1Target,
  PerformanceLevelNumber,
  PerformanceNode,
  ProjectBundle,
  ResponsiblePerson,
} from '../../types/models';

export interface LinkToPhase1ApplyResult {
  updatedBundle: ProjectBundle;
  linkRecord: LinkedPhase1Target;
}

interface LinkToPhase1ModalProps {
  item: ExtractedPerformanceInfo;
  bundle: ProjectBundle;
  onClose: () => void;
  onConfirmApply: (result: LinkToPhase1ApplyResult) => Promise<void>;
}

type TargetCategory = 'node' | 'indicator' | 'target' | 'responsible' | 'cascading';

export function LinkToPhase1Modal({
  item,
  bundle,
  onClose,
  onConfirmApply,
}: LinkToPhase1ModalProps) {
  const effectiveValue = (item.editedText ?? item.originalText).trim();
  const [step, setStep] = useState<'select' | 'confirm'>('select');
  const [targetType, setTargetType] = useState<TargetCategory>(() => {
    if (item.infoType === 'indikator' || item.infoType === 'definisi_operasional' || item.infoType === 'formula' || item.infoType === 'satuan' || item.infoType === 'baseline') {
      return 'indicator';
    }
    if (item.infoType === 'target') return 'target';
    if (item.infoType === 'penanggung_jawab') return 'responsible';
    if (item.infoType === 'program' || item.infoType === 'kegiatan' || item.infoType === 'subkegiatan') {
      return 'cascading';
    }
    return 'node';
  });

  // Node target options
  const [selectedNodeId, setSelectedNodeId] = useState(bundle.nodes[0]?.id ?? '__NEW__');
  const [nodeField, setNodeField] = useState<
    'title' | 'description' | 'analysisNotes' | 'sourceRefOnly'
  >('sourceRefOnly');
  const [newNodeLevel, setNewNodeLevel] = useState<PerformanceLevelNumber>(3);

  // Indicator target options
  const [selectedIndicatorId, setSelectedIndicatorId] = useState(
    bundle.indicators[0]?.id ?? '__NEW__'
  );
  const [indicatorField, setIndicatorField] = useState<
    'name' | 'operationalDefinition' | 'formula' | 'unit' | 'baseline' | 'dataSource'
  >(() => {
    if (item.infoType === 'definisi_operasional') return 'operationalDefinition';
    if (item.infoType === 'formula') return 'formula';
    if (item.infoType === 'satuan') return 'unit';
    if (item.infoType === 'baseline') return 'baseline';
    return 'name';
  });

  // Annual Target options
  const [targetNodeId, setTargetNodeId] = useState(bundle.nodes[0]?.id ?? '');
  const [targetIndicatorId, setTargetIndicatorId] = useState(
    bundle.indicators[0]?.id ?? ''
  );
  const [targetYear, setTargetYear] = useState<number>(bundle.project.startYear);
  const [targetUnitOverride, setTargetUnitOverride] = useState('');

  // Responsible options
  const [respMode, setRespMode] = useState<'directory' | 'node'>('directory');
  const [respNodeId, setRespNodeId] = useState(bundle.nodes[0]?.id ?? '');

  // Cascading options
  const [selectedCascadingId, setSelectedCascadingId] = useState(
    bundle.cascading[0]?.id ?? '__NEW__'
  );
  const [cascadingField, setCascadingField] = useState<
    'strategicGoal' | 'programName' | 'activityName' | 'subActivityName' | 'responsible'
  >(() => {
    if (item.infoType === 'program') return 'programName';
    if (item.infoType === 'kegiatan') return 'activityName';
    if (item.infoType === 'subkegiatan') return 'subActivityName';
    if (item.infoType === 'penanggung_jawab') return 'responsible';
    return 'strategicGoal';
  });
  const [cascadingNodeId, setCascadingNodeId] = useState(bundle.nodes[0]?.id ?? '');

  const [applying, setApplying] = useState(false);

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = bundle.project.startYear; y <= bundle.project.endYear; y++) arr.push(y);
    return arr;
  }, [bundle.project.startYear, bundle.project.endYear]);

  // Compute human-readable diff preview before confirmation
  const diffPreview = useMemo(() => {
    const sourceLocation = [
      item.sourceRef.documentName,
      item.sourceRef.category,
      item.sourceRef.pageOrSheet,
      item.sourceRef.rowNumber ? `Baris ${item.sourceRef.rowNumber}` : '',
      item.sourceRef.columnLetter ? `Kolom ${item.sourceRef.columnLetter}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    if (targetType === 'node') {
      if (selectedNodeId === '__NEW__') {
        return {
          targetTitle: `Buat Simpul Baru (Level ${newNodeLevel})`,
          beforeValue: '(Simpul baru — belum ada data)',
          afterValue: effectiveValue,
          sourceLocation,
        };
      }
      const n = bundle.nodes.find((x) => x.id === selectedNodeId);
      const beforeVal =
        nodeField === 'title'
          ? n?.title
          : nodeField === 'description'
            ? n?.description
            : nodeField === 'analysisNotes'
              ? n?.analysisNotes
              : `${n?.sourceReferences.length ?? 0} referensi sumber tercatat`;
      return {
        targetTitle: `Simpul L${n?.level ?? '?'}: ${n?.title ?? '-'} (${nodeField})`,
        beforeValue: beforeVal || '(Kosong)',
        afterValue:
          nodeField === 'sourceRefOnly'
            ? `Tambahkan referensi sumber: ${sourceLocation}`
            : `${effectiveValue} (+ referensi sumber dokumen)`,
        sourceLocation,
      };
    }

    if (targetType === 'indicator') {
      if (selectedIndicatorId === '__NEW__') {
        return {
          targetTitle: 'Buat Indikator Baru di Kamus Indikator',
          beforeValue: '(Indikator baru — belum ada data)',
          afterValue: `${indicatorField}: ${effectiveValue}`,
          sourceLocation,
        };
      }
      const ind = bundle.indicators.find((x) => x.id === selectedIndicatorId);
      const beforeVal = ind?.[indicatorField] ?? '';
      return {
        targetTitle: `Indikator: ${ind?.name ?? '-'} (${indicatorField})`,
        beforeValue: beforeVal || '(Kosong)',
        afterValue: effectiveValue,
        sourceLocation,
      };
    }

    if (targetType === 'target') {
      const ind = bundle.indicators.find((x) => x.id === targetIndicatorId);
      const node = bundle.nodes.find((x) => x.id === targetNodeId);
      const existing = bundle.targets.find(
        (t) =>
          t.nodeId === targetNodeId &&
          t.indicatorId === targetIndicatorId &&
          t.year === targetYear
      );
      return {
        targetTitle: `Target Tahun ${targetYear} · ${node?.title ?? '-'}`,
        beforeValue: existing ? `${existing.targetValue} ${existing.unit}` : '(Belum diisi)',
        afterValue: `${effectiveValue} ${targetUnitOverride.trim() || ind?.unit || existing?.unit || '-'}`,
        sourceLocation,
      };
    }

    if (targetType === 'responsible') {
      if (respMode === 'directory') {
        return {
          targetTitle: 'Tambah ke Daftar Penanggung Jawab OPD',
          beforeValue: '(Entri baru di Identitas & Daftar Penanggung Jawab)',
          afterValue: effectiveValue,
          sourceLocation,
        };
      }
      const node = bundle.nodes.find((x) => x.id === respNodeId);
      return {
        targetTitle: `Penanggung Jawab Simpul L${node?.level ?? '?'}: ${node?.title ?? '-'}`,
        beforeValue: node?.responsible || '(Kosong)',
        afterValue: effectiveValue,
        sourceLocation,
      };
    }

    // cascading
    if (selectedCascadingId === '__NEW__') {
      return {
        targetTitle: `Buat Baris Cascading Baru (${cascadingField})`,
        beforeValue: '(Entri cascading baru)',
        afterValue: effectiveValue,
        sourceLocation,
      };
    }
    const cas = bundle.cascading.find((c) => c.id === selectedCascadingId);
    return {
      targetTitle: `Entri Cascading (${cascadingField})`,
      beforeValue: (cas?.[cascadingField] as string) || '(Kosong)',
      afterValue: effectiveValue,
      sourceLocation,
    };
  }, [
    item,
    effectiveValue,
    targetType,
    selectedNodeId,
    nodeField,
    newNodeLevel,
    selectedIndicatorId,
    indicatorField,
    targetNodeId,
    targetIndicatorId,
    targetYear,
    targetUnitOverride,
    respMode,
    respNodeId,
    selectedCascadingId,
    cascadingField,
    bundle,
  ]);

  const handleConfirm = async () => {
    setApplying(true);
    try {
      const now = new Date().toISOString();
      const pageLabel = [
        item.sourceRef.pageOrSheet,
        item.sourceRef.rowNumber ? `Brs ${item.sourceRef.rowNumber}` : '',
        item.sourceRef.columnLetter ? `Kol ${item.sourceRef.columnLetter}` : '',
      ]
        .filter(Boolean)
        .join(', ');

      let nextBundle: ProjectBundle = { ...bundle };
      let linkRecord: LinkedPhase1Target;

      if (targetType === 'node') {
        if (selectedNodeId === '__NEW__') {
          const newId = `node-${Date.now()}`;
          const cfg =
            bundle.project.levelConfigs.find((c) => c.level === newNodeLevel) ??
            bundle.project.levelConfigs[0];
          const newNode: PerformanceNode = {
            id: newId,
            projectId: bundle.project.id,
            level: newNodeLevel,
            levelType: cfg.outcomeCategory,
            title: effectiveValue,
            description: `Ditautkan dari dokumen: ${item.sourceRef.documentName} (${pageLabel})`,
            responsible: '',
            indicatorIds: [],
            targetIds: [],
            sourceReferences: [
              {
                documentId: item.sourceRef.documentId,
                documentTitle: `${item.sourceRef.documentName} [${item.sourceRef.category}]`,
                pageOrSheet: pageLabel,
              },
            ],
            position: { x: 260, y: (newNodeLevel - 1) * 210 + 40 },
            analysisNotes: `Kutipan asli: "${item.originalText}"`,
            verificationStatus: 'perlu_pemeriksaan',
            createdAt: now,
            updatedAt: now,
          };
          nextBundle = { ...nextBundle, nodes: [...nextBundle.nodes, newNode] };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'node',
            targetId: newId,
            targetLabel: `Simpul L${newNodeLevel}: ${effectiveValue.slice(0, 60)}`,
            appliedField: 'new_node',
            linkedAt: now,
          };
        } else {
          const targetNode = nextBundle.nodes.find((n) => n.id === selectedNodeId);
          if (!targetNode) throw new Error('Simpul tujuan tidak ditemukan.');
          const nextSourceRefs = [
            ...targetNode.sourceReferences,
            {
              documentId: item.sourceRef.documentId,
              documentTitle: `${item.sourceRef.documentName} [${item.sourceRef.category}]`,
              pageOrSheet: pageLabel,
            },
          ];
          const updatedNode: PerformanceNode = {
            ...targetNode,
            title: nodeField === 'title' ? effectiveValue : targetNode.title,
            description:
              nodeField === 'description'
                ? targetNode.description
                  ? `${targetNode.description}\n\n${effectiveValue}`
                  : effectiveValue
                : targetNode.description,
            analysisNotes:
              nodeField === 'analysisNotes'
                ? targetNode.analysisNotes
                  ? `${targetNode.analysisNotes}\n\n${effectiveValue}`
                  : effectiveValue
                : targetNode.analysisNotes,
            sourceReferences: nextSourceRefs,
            updatedAt: now,
          };
          nextBundle = {
            ...nextBundle,
            nodes: nextBundle.nodes.map((n) =>
              n.id === updatedNode.id ? updatedNode : n
            ),
          };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'node',
            targetId: updatedNode.id,
            targetLabel: `Simpul L${updatedNode.level}: ${updatedNode.title.slice(0, 60)}`,
            appliedField: nodeField,
            linkedAt: now,
          };
        }
      } else if (targetType === 'indicator') {
        if (selectedIndicatorId === '__NEW__') {
          const newId = `ind-${Date.now()}`;
          const newInd: Indicator = {
            id: newId,
            projectId: bundle.project.id,
            name: indicatorField === 'name' ? effectiveValue : 'Indikator Baru (Dari Dokumen)',
            operationalDefinition:
              indicatorField === 'operationalDefinition' ? effectiveValue : '',
            formula: indicatorField === 'formula' ? effectiveValue : '',
            unit: indicatorField === 'unit' ? effectiveValue : '-',
            indicatorType: 'IKK',
            dataSource:
              indicatorField === 'dataSource'
                ? effectiveValue
                : `${item.sourceRef.documentName} (${pageLabel})`,
            responsible: '',
            baseline: indicatorField === 'baseline' ? effectiveValue : '',
            nodeIds: [],
            createdAt: now,
            updatedAt: now,
          };
          nextBundle = {
            ...nextBundle,
            indicators: [...nextBundle.indicators, newInd],
          };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'indicator',
            targetId: newId,
            targetLabel: `Indikator Baru: ${newInd.name.slice(0, 60)}`,
            appliedField: indicatorField,
            linkedAt: now,
          };
        } else {
          const ind = nextBundle.indicators.find((i) => i.id === selectedIndicatorId);
          if (!ind) throw new Error('Indikator tujuan tidak ditemukan.');
          const updatedInd: Indicator = {
            ...ind,
            [indicatorField]: effectiveValue,
            updatedAt: now,
          };
          nextBundle = {
            ...nextBundle,
            indicators: nextBundle.indicators.map((i) =>
              i.id === updatedInd.id ? updatedInd : i
            ),
          };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'indicator',
            targetId: updatedInd.id,
            targetLabel: `Indikator: ${updatedInd.name.slice(0, 60)}`,
            appliedField: indicatorField,
            linkedAt: now,
          };
        }
      } else if (targetType === 'target') {
        if (!targetNodeId) throw new Error('Pilih simpul kinerja tujuan terlebih dahulu.');
        const ind = nextBundle.indicators.find((i) => i.id === targetIndicatorId);
        const unit = targetUnitOverride.trim() || ind?.unit || '-';
        const existingIdx = nextBundle.targets.findIndex(
          (t) =>
            t.nodeId === targetNodeId &&
            t.indicatorId === (targetIndicatorId || 'unlinked') &&
            t.year === targetYear
        );
        const targetId =
          existingIdx >= 0
            ? nextBundle.targets[existingIdx].id
            : `t-${targetNodeId}-${targetYear}-${Date.now()}`;
        const nextTarget: AnnualTarget = {
          id: targetId,
          projectId: bundle.project.id,
          indicatorId: targetIndicatorId || 'unlinked',
          nodeId: targetNodeId,
          year: targetYear,
          targetValue: effectiveValue,
          unit,
          notes: `Sumber: ${item.sourceRef.documentName} (${pageLabel})`,
          createdAt: existingIdx >= 0 ? nextBundle.targets[existingIdx].createdAt : now,
          updatedAt: now,
        };
        const nextTargets =
          existingIdx >= 0
            ? nextBundle.targets.map((t, i) => (i === existingIdx ? nextTarget : t))
            : [...nextBundle.targets, nextTarget];
        nextBundle = { ...nextBundle, targets: nextTargets };
        linkRecord = {
          id: `lnk-${Date.now()}`,
          targetType: 'target',
          targetId,
          targetLabel: `Target ${targetYear}: ${effectiveValue} ${unit}`,
          appliedField: `year_${targetYear}`,
          linkedAt: now,
        };
      } else if (targetType === 'responsible') {
        if (respMode === 'directory') {
          const newId = `resp-${Date.now()}`;
          const newPerson: ResponsiblePerson = {
            id: newId,
            projectId: bundle.project.id,
            name: effectiveValue,
            positionTitle: effectiveValue,
            unitName: bundle.project.organizationName,
            roleCategory: `Dari Dokumen (${item.sourceRef.category})`,
            createdAt: now,
            updatedAt: now,
          };
          nextBundle = {
            ...nextBundle,
            responsibles: [...nextBundle.responsibles, newPerson],
          };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'responsible',
            targetId: newId,
            targetLabel: `PJ: ${effectiveValue}`,
            appliedField: 'directory',
            linkedAt: now,
          };
        } else {
          const node = nextBundle.nodes.find((n) => n.id === respNodeId);
          if (!node) throw new Error('Simpul tujuan tidak ditemukan.');
          const updatedNode: PerformanceNode = {
            ...node,
            responsible: effectiveValue,
            updatedAt: now,
          };
          nextBundle = {
            ...nextBundle,
            nodes: nextBundle.nodes.map((n) =>
              n.id === updatedNode.id ? updatedNode : n
            ),
          };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'responsible',
            targetId: updatedNode.id,
            targetLabel: `PJ Simpul L${updatedNode.level}: ${effectiveValue}`,
            appliedField: 'node.responsible',
            linkedAt: now,
          };
        }
      } else {
        if (selectedCascadingId === '__NEW__') {
          const node = nextBundle.nodes.find((n) => n.id === cascadingNodeId);
          const newId = `cas-${Date.now()}`;
          const newCas: CascadingEntry = {
            id: newId,
            projectId: bundle.project.id,
            nodeId: node?.id ?? '',
            level: node?.level ?? 5,
            strategicGoal: cascadingField === 'strategicGoal' ? effectiveValue : '',
            programName: cascadingField === 'programName' ? effectiveValue : '',
            activityName: cascadingField === 'activityName' ? effectiveValue : '',
            subActivityName: cascadingField === 'subActivityName' ? effectiveValue : '',
            responsible:
              cascadingField === 'responsible'
                ? effectiveValue
                : node?.responsible ?? '-',
            renstraRef:
              item.sourceRef.category === 'Renstra'
                ? `${item.sourceRef.documentName} (${pageLabel})`
                : '',
            renjaRef:
              item.sourceRef.category === 'Renja'
                ? `${item.sourceRef.documentName} (${pageLabel})`
                : '',
            notes: `Kutipan sumber: "${item.originalText.slice(0, 120)}"`,
            createdAt: now,
            updatedAt: now,
          };
          nextBundle = {
            ...nextBundle,
            cascading: [...nextBundle.cascading, newCas],
          };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'cascading',
            targetId: newId,
            targetLabel: `Cascading Baru: ${effectiveValue.slice(0, 60)}`,
            appliedField: cascadingField,
            linkedAt: now,
          };
        } else {
          const cas = nextBundle.cascading.find((c) => c.id === selectedCascadingId);
          if (!cas) throw new Error('Entri cascading tidak ditemukan.');
          const updatedCas: CascadingEntry = {
            ...cas,
            [cascadingField]: effectiveValue,
            updatedAt: now,
          };
          nextBundle = {
            ...nextBundle,
            cascading: nextBundle.cascading.map((c) =>
              c.id === updatedCas.id ? updatedCas : c
            ),
          };
          linkRecord = {
            id: `lnk-${Date.now()}`,
            targetType: 'cascading',
            targetId: updatedCas.id,
            targetLabel: `Cascading (${cascadingField}): ${effectiveValue.slice(0, 60)}`,
            appliedField: cascadingField,
            linkedAt: now,
          };
        }
      }

      await onConfirmApply({ updatedBundle: nextBundle, linkRecord });
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {step === 'select'
              ? 'Hubungkan Informasi ke Pohon Kinerja'
              : 'Konfirmasi Perubahan Data'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          {/* Source quote summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
            <div className="font-semibold text-slate-700">
              Nilai yang Akan Dihubungkan ({item.infoType.replace(/_/g, ' ')})
            </div>
            <p className="text-slate-900 font-medium">{effectiveValue}</p>
            <p className="text-[11px] text-slate-500">
              Sumber: {item.sourceRef.documentName} · {item.sourceRef.category} ·{' '}
              {item.sourceRef.pageOrSheet}
              {item.sourceRef.rowNumber ? ` · Baris ${item.sourceRef.rowNumber}` : ''}
              {item.sourceRef.columnLetter
                ? ` · Kolom ${item.sourceRef.columnLetter}`
                : ''}
            </p>
          </div>

          {step === 'select' ? (
            <>
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Tujuan Entitas Tahap 1
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {(
                    [
                      ['node', 'Simpul'],
                      ['indicator', 'Indikator'],
                      ['target', 'Target'],
                      ['responsible', 'Penanggung Jwb'],
                      ['cascading', 'Cascading'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTargetType(val)}
                      className={`px-2 py-2 rounded-lg border font-semibold transition-colors ${
                        targetType === val
                          ? 'bg-[#0F2547] text-white border-[#0F2547]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {targetType === 'node' && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Pilih Simpul Pohon Kinerja
                    </label>
                    <select
                      value={selectedNodeId}
                      onChange={(e) => setSelectedNodeId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      {bundle.nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          L{n.level} — {n.title}
                        </option>
                      ))}
                      <option value="__NEW__">+ Buat Simpul Baru dari Informasi Ini</option>
                    </select>
                  </div>

                  {selectedNodeId === '__NEW__' ? (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Level Simpul Baru
                      </label>
                      <select
                        value={newNodeLevel}
                        onChange={(e) =>
                          setNewNodeLevel(Number(e.target.value) as PerformanceLevelNumber)
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      >
                        {bundle.project.levelConfigs.map((cfg) => (
                          <option key={cfg.level} value={cfg.level}>
                            Level {cfg.level} — {cfg.outcomeCategory}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Tindakan pada Simpul Terpilih
                      </label>
                      <select
                        value={nodeField}
                        onChange={(e) =>
                          setNodeField(e.target.value as typeof nodeField)
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      >
                        <option value="sourceRefOnly">
                          Tambahkan sebagai Referensi Sumber saja (tidak ubah rumusan)
                        </option>
                        <option value="title">
                          Perbarui Nama / Rumusan Hasil Kinerja
                        </option>
                        <option value="description">
                          Tambahkan ke Deskripsi Simpul
                        </option>
                        <option value="analysisNotes">
                          Tambahkan ke Catatan Analisis
                        </option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {targetType === 'indicator' && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Pilih Indikator pada Kamus
                    </label>
                    <select
                      value={selectedIndicatorId}
                      onChange={(e) => setSelectedIndicatorId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      {bundle.indicators.map((ind) => (
                        <option key={ind.id} value={ind.id}>
                          {ind.name} ({ind.unit})
                        </option>
                      ))}
                      <option value="__NEW__">+ Buat Indikator Baru di Kamus</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Atribut Indikator yang Diisi
                    </label>
                    <select
                      value={indicatorField}
                      onChange={(e) =>
                        setIndicatorField(e.target.value as typeof indicatorField)
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      <option value="name">Nama Indikator</option>
                      <option value="operationalDefinition">Definisi Operasional</option>
                      <option value="formula">Formula Pengukuran</option>
                      <option value="unit">Satuan</option>
                      <option value="baseline">Baseline</option>
                      <option value="dataSource">Sumber Data</option>
                    </select>
                  </div>
                </div>
              )}

              {targetType === 'target' && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Simpul Pohon Kinerja
                    </label>
                    <select
                      value={targetNodeId}
                      onChange={(e) => setTargetNodeId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      {bundle.nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          L{n.level} — {n.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Indikator Terkait
                      </label>
                      <select
                        value={targetIndicatorId}
                        onChange={(e) => setTargetIndicatorId(e.target.value)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                      >
                        <option value="">-- Umum Simpul --</option>
                        {bundle.indicators.map((ind) => (
                          <option key={ind.id} value={ind.id}>
                            {ind.name} ({ind.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Tahun Target
                      </label>
                      <select
                        value={targetYear}
                        onChange={(e) => setTargetYear(Number(e.target.value))}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                      >
                        {years.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Satuan (opsional jika ingin menimpa satuan indikator)
                    </label>
                    <input
                      type="text"
                      value={targetUnitOverride}
                      onChange={(e) => setTargetUnitOverride(e.target.value)}
                      placeholder="Kosongkan untuk memakai satuan indikator"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {targetType === 'responsible' && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Tujuan Penanggung Jawab
                    </label>
                    <select
                      value={respMode}
                      onChange={(e) =>
                        setRespMode(e.target.value as 'directory' | 'node')
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      <option value="directory">
                        Tambahkan ke Daftar Penanggung Jawab OPD
                      </option>
                      <option value="node">
                        Tetapkan sebagai Penanggung Jawab Simpul Pohon
                      </option>
                    </select>
                  </div>
                  {respMode === 'node' && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Pilih Simpul Pohon
                      </label>
                      <select
                        value={respNodeId}
                        onChange={(e) => setRespNodeId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      >
                        {bundle.nodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            L{n.level} — {n.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {targetType === 'cascading' && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Pilih Baris Cascading
                    </label>
                    <select
                      value={selectedCascadingId}
                      onChange={(e) => setSelectedCascadingId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      {bundle.cascading.map((c) => (
                        <option key={c.id} value={c.id}>
                          L{c.level} — {c.programName || c.strategicGoal}
                        </option>
                      ))}
                      <option value="__NEW__">+ Buat Baris Cascading Baru</option>
                    </select>
                  </div>
                  {selectedCascadingId === '__NEW__' && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Tautkan ke Simpul Pohon
                      </label>
                      <select
                        value={cascadingNodeId}
                        onChange={(e) => setCascadingNodeId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      >
                        {bundle.nodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            L{n.level} — {n.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kolom Cascading yang Diisi
                    </label>
                    <select
                      value={cascadingField}
                      onChange={(e) =>
                        setCascadingField(e.target.value as typeof cascadingField)
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      <option value="strategicGoal">Sasaran Strategis</option>
                      <option value="programName">Program</option>
                      <option value="activityName">Kegiatan</option>
                      <option value="subActivityName">Subkegiatan</option>
                      <option value="responsible">Penanggung Jawab</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => setStep('confirm')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                >
                  <span>Lanjut ke Konfirmasi</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Step 2: Explicit User Confirmation before modifying existing data */}
              <div className="border border-amber-200 bg-amber-50 rounded-lg p-3.5 space-y-2">
                <p className="font-bold text-amber-900">
                  Konfirmasi Perubahan Data Proyek
                </p>
                <p className="text-amber-800 leading-relaxed">
                  Pastikan perubahan berikut sudah sesuai sebelum memperbarui data Tahap 1.
                  Kutipan asli dokumen tetap tersimpan sebagai jejak sumber.
                </p>
              </div>

              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                <div className="p-3">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Target Perubahan
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {diffPreview.targetTitle}
                  </p>
                </div>
                <div className="p-3 bg-slate-50/60">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Nilai Sebelumnya (Data Eksisting)
                  </span>
                  <p className="text-slate-700 mt-0.5">{diffPreview.beforeValue}</p>
                </div>
                <div className="p-3 bg-emerald-50/40">
                  <span className="text-[11px] font-semibold text-emerald-800">
                    Nilai Baru yang Akan Diterapkan
                  </span>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {diffPreview.afterValue}
                  </p>
                </div>
                <div className="p-3">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Sumber Tercatat
                  </span>
                  <p className="text-slate-600 mt-0.5">{diffPreview.sourceLocation}</p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  className="px-3.5 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  disabled={applying}
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {applying ? 'Menerapkan...' : 'Konfirmasi & Terapkan Perubahan'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
