import { memo } from 'react';
import { Handle, Node, NodeProps, Position } from '@xyflow/react';
import { ChevronDown, ChevronRight, Copy, FileSearch, User } from 'lucide-react';
import { LevelConfig, PerformanceNode } from '../../types/models';

export interface PerformanceNodeFlowData extends Record<string, unknown> {
  node: PerformanceNode;
  levelConfig: LevelConfig;
  primaryIndicatorName: string;
  primaryIndicatorUnit: string;
  allIndicators?: Array<{ name: string; unit?: string; targetText?: string }>;
  nomenclatureName?: string;
  displayStyle?: 'modern' | 'solid_poster' | 'solid_cascading';
  childCount: number;
  parentCount: number;
  isHighlighted: boolean;
  isDimmed: boolean;
  onOpenDetail: (nodeId: string) => void;
  onToggleCollapse: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
}

export type PerformanceFlowNode = Node<PerformanceNodeFlowData, 'performanceNode'>;

function getCascadingFieldLabels(level: PerformanceNode['level']) {
  switch (level) {
    case 1:
      return {
        goalLabel: 'Sasaran Strategis RPJMD (Ultimate Outcome)',
        indLabel: 'Indikator Sasaran (Ultimate Outcome)',
        nomLabel: null,
      };
    case 2:
      return {
        goalLabel: 'Sasaran Strategis Renstra PD (Intermediate Outcome)',
        indLabel: 'Indikator Sasaran Strategis Renstra PD (Intermediate Outcome)',
        nomLabel: null,
      };
    case 3:
      return {
        goalLabel: 'Sasaran Program (Intermediate Outcome)',
        indLabel: 'Indikator Sasaran Program (Intermediate Outcome)',
        nomLabel: 'Nama Program',
      };
    case 4:
      return {
        goalLabel: 'Sasaran Kegiatan (Immediate Outcome)',
        indLabel: 'Indikator Kegiatan (Immediate Outcome)',
        nomLabel: 'Nama Kegiatan',
      };
    case 5:
    default:
      return {
        goalLabel: 'Sasaran Sub Kegiatan (Output)',
        indLabel: 'Indikator Sub Kegiatan (Output)',
        nomLabel: 'Nama Sub Kegiatan',
      };
  }
}

function PerformanceNodeCardComponent({
  data,
  selected,
}: NodeProps<PerformanceFlowNode>) {
  const {
    node,
    levelConfig,
    primaryIndicatorName,
    primaryIndicatorUnit,
    allIndicators,
    nomenclatureName,
    displayStyle = 'modern',
    childCount,
    parentCount,
    isHighlighted,
    isDimmed,
    onOpenDetail,
    onToggleCollapse,
    onDuplicateNode,
  } = data;

  const statusLabels: Record<PerformanceNode['verificationStatus'], string> = {
    draft: 'Draft',
    perlu_pemeriksaan: 'Perlu Reviu',
    terverifikasi: 'Terverifikasi',
    revisi: 'Revisi',
  };

  const indicatorRows =
    allIndicators && allIndicators.length > 0
      ? allIndicators
      : primaryIndicatorName
      ? [{ name: primaryIndicatorName, unit: primaryIndicatorUnit }]
      : [];

  if (displayStyle === 'solid_poster' || displayStyle === 'solid_cascading') {
    const crossCuts = node.externalCrossCuttingNotes ?? [];
    const isCascading = displayStyle === 'solid_cascading';
    const casLabels = getCascadingFieldLabels(node.level);
    const resolvedNomenclature = (nomenclatureName ?? node.nomenclatureName ?? '').trim();

    return (
      <div className={`${isCascading ? 'w-[300px]' : 'w-[280px]'} transition-all duration-150 ${isDimmed ? 'opacity-35' : 'opacity-100'}`}>
        <div
          onClick={() => onOpenDetail(node.id)}
          className={`relative rounded-lg border-[1.5px] px-3 py-2.5 cursor-pointer transition-all ${
            selected
              ? 'border-[#0F2547] ring-2 ring-[#0F2547]/40 shadow-lg'
              : isHighlighted
                ? 'border-amber-500 ring-2 ring-amber-400/50 shadow-md'
                : 'border-slate-900/75 shadow-xs hover:shadow-md'
          }`}
          style={{
            backgroundColor: levelConfig.color,
            color: levelConfig.textColor,
          }}
        >
          <Handle
            type="target"
            position={Position.Top}
            className="!w-2.5 !h-2.5 !bg-slate-900 !border !border-white"
          />

          {/* Compact top utility controls */}
          <div className="flex items-center justify-between gap-1 mb-1 opacity-80">
            <span className="text-[9px] font-mono tabular-nums font-bold tracking-tight">
              L{node.level} {isCascading ? '· Cascading' : ''}
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDuplicateNode(node.id);
                }}
                className="p-0.5 rounded hover:bg-black/15"
                title="Duplikasi simpul"
                aria-label="Duplikasi simpul"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDetail(node.id);
                }}
                className="p-0.5 rounded hover:bg-black/15"
                title="Buka detail simpul"
                aria-label="Buka detail simpul"
              >
                <FileSearch className="w-3 h-3" />
              </button>
            </div>
          </div>

          {isCascading ? (
            <div className="space-y-1.5 text-center text-[10.5px] leading-snug">
              <div>
                <p className="font-bold">{casLabels.goalLabel} :</p>
                <p className="font-semibold">{node.title}</p>
              </div>

              <div className="pt-1 border-t border-current/25">
                <p className="font-bold">{casLabels.indLabel} :</p>
                {indicatorRows.length > 0 ? (
                  <div className="space-y-0.5 mt-0.5">
                    {indicatorRows.map((ind, idx) => {
                      const suffix = ind.targetText
                        ? ` (${ind.targetText})`
                        : ind.unit
                        ? ` (${ind.unit})`
                        : '';
                      return (
                        <p key={idx}>
                          {indicatorRows.length > 1 ? `- ${ind.name}${suffix}` : `${ind.name}${suffix}`}
                        </p>
                      );
                    })}
                  </div>
                ) : (
                  <p className="italic opacity-75">Belum ada indikator</p>
                )}
              </div>

              {casLabels.nomLabel && (
                <div className="pt-1 border-t border-current/20">
                  <p className="font-bold">{casLabels.nomLabel} :</p>
                  <p className={resolvedNomenclature ? '' : 'italic opacity-75'}>
                    {resolvedNomenclature || 'Belum diisi'}
                  </p>
                </div>
              )}

              <div className="pt-1 border-t border-current/20 text-[9.5px] opacity-95">
                <span className="font-bold">Pengampu : </span>
                <span>{node.responsible || '-'}</span>
              </div>
            </div>
          ) : (
            <>
              {/* Centered Title */}
              <h4 className="text-[12px] font-bold leading-snug text-center">
                {node.title}
              </h4>

              {/* Divider + Indicators */}
              <div className="mt-2 pt-1.5 border-t border-current/25 space-y-1 text-center">
                {indicatorRows.length > 0 ? (
                  indicatorRows.map((ind, idx) => (
                    <p key={idx} className="text-[10.5px] leading-snug font-medium">
                      {ind.name}
                      {ind.unit ? ` (${ind.unit})` : ''}
                    </p>
                  ))
                ) : (
                  <p className="text-[10px] italic opacity-75">Belum ada indikator</p>
                )}
              </div>

              {/* Pengampu / Penanggung Jawab */}
              {node.responsible && (
                <p className="mt-1.5 pt-1 border-t border-current/20 text-[9.5px] text-center opacity-90">
                  Pengampu: {node.responsible}
                </p>
              )}
            </>
          )}

          {childCount > 0 && (
            <div className="mt-1.5 flex justify-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCollapse(node.id);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/15 hover:bg-black/25 text-[9.5px] font-semibold"
              >
                {node.isCollapsed ? (
                  <>
                    <ChevronRight className="w-2.5 h-2.5" />
                    <span>Expand ({childCount})</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-2.5 h-2.5" />
                    <span>Cabang ({childCount})</span>
                  </>
                )}
              </button>
            </div>
          )}

          <Handle
            type="source"
            position={Position.Bottom}
            className="!w-2.5 !h-2.5 !bg-slate-900 !border !border-white"
          />
        </div>

        {/* External Cross Cut Partner Boxes below node */}
        {crossCuts.length > 0 && (
          <div className="mt-1.5 space-y-1 pl-3 border-l border-dashed border-slate-500 ml-4">
            {crossCuts.map((cc, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-800 leading-snug shadow-2xs"
              >
                <span className="font-bold text-slate-900">Cross Cut · </span>
                <span>{cc}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`w-[300px] bg-white rounded-xl border transition-all duration-150 ${
        selected
          ? 'border-[#0F2547] ring-2 ring-[#0F2547]/25 shadow-lg'
          : isHighlighted
            ? 'border-amber-500 ring-2 ring-amber-400/40 shadow-md'
            : 'border-slate-200 shadow-sm hover:border-slate-300 hover:shadow'
      } ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
    >
      {/* Top Target Handle (supports multiple incoming parents / crosscutting) */}
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-[#0F2547] !border-2 !border-white"
      />

      {/* Level Color Header Strip */}
      <div
        className="px-3.5 py-2 rounded-t-[11px] flex items-center justify-between gap-2"
        style={{
          backgroundColor: levelConfig.color,
          color: levelConfig.textColor,
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-bold font-mono tabular-nums tracking-tight shrink-0">
            LEVEL {node.level}
          </span>
          <span aria-hidden="true" className="opacity-70">·</span>
          <span className="text-[11px] font-semibold truncate">
            {node.levelType || levelConfig.outcomeCategory}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicateNode(node.id);
            }}
            className="p-1 rounded hover:bg-black/15 transition-colors"
            title="Duplikasi simpul"
            aria-label="Duplikasi simpul"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetail(node.id);
            }}
            className="p-1 rounded hover:bg-black/15 transition-colors"
            title="Buka detail simpul"
            aria-label="Buka detail simpul"
          >
            <FileSearch className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Node Body */}
      <div
        className="p-3.5 space-y-2.5 cursor-pointer"
        onClick={() => onOpenDetail(node.id)}
      >
        {/* Rumusan Hasil Kinerja */}
        <h4 className="text-[13px] font-bold text-slate-900 leading-snug line-clamp-3">
          {node.title}
        </h4>

        {/* Indikator Utama */}
        <div className="pt-2 border-t border-slate-100 space-y-1">
          <p className="text-[10px] font-semibold text-slate-400">Indikator Utama</p>
          <p className="text-xs text-slate-700 leading-snug line-clamp-2">
            {primaryIndicatorName ? (
              <>
                {primaryIndicatorName}{' '}
                {primaryIndicatorUnit && (
                  <span className="font-mono text-[11px] text-slate-500">
                    ({primaryIndicatorUnit})
                  </span>
                )}
              </>
            ) : (
              <span className="text-red-600 italic">Belum ada indikator terhubung</span>
            )}
          </p>
        </div>

        {/* Penanggung Jawab & Footer Metadata */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-slate-600 min-w-0">
            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">
              {node.responsible || <span className="text-amber-700 italic">Belum ada PJ</span>}
            </span>
          </div>
          <span className="text-[10px] font-medium text-slate-500 shrink-0">
            {statusLabels[node.verificationStatus]}
          </span>
        </div>

        {/* Optional Branch Collapse / Multi-parent info */}
        {(childCount > 0 || parentCount > 1 || node.isIllustrative || (node.externalCrossCuttingNotes?.length ?? 0) > 0) && (
          <div className="pt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <div className="flex items-center gap-1.5">
              {parentCount > 1 && (
                <span className="font-medium text-amber-700">
                  {parentCount} induk (crosscutting)
                </span>
              )}
              {(node.externalCrossCuttingNotes?.length ?? 0) > 0 && (
                <span className="font-medium text-slate-600">
                  {node.externalCrossCuttingNotes!.length} Cross Cut
                </span>
              )}
              {node.isIllustrative && (
                <span className="font-medium text-slate-400">ILUSTRATIF</span>
              )}
            </div>
            {childCount > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCollapse(node.id);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition-colors"
                title={node.isCollapsed ? 'Tampilkan cabang anak' : 'Sembunyikan cabang anak'}
              >
                {node.isCollapsed ? (
                  <>
                    <ChevronRight className="w-3 h-3" />
                    <span>Expand ({childCount})</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3 h-3" />
                    <span>Cabang ({childCount})</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Source Handle (supports multiple children) */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-[#0F2547] !border-2 !border-white"
      />
    </div>
  );
}

export const PerformanceNodeCard = memo(PerformanceNodeCardComponent);
