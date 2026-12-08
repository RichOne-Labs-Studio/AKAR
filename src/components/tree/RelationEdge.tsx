import {
  BaseEdge,
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  getSmoothStepPath,
} from '@xyflow/react';
import { NodeRelation, RelationType } from '../../types/models';

export interface RelationEdgeFlowData extends Record<string, unknown> {
  relation: NodeRelation;
  onSelectEdge: (relation: NodeRelation) => void;
}

export type RelationFlowEdge = Edge<RelationEdgeFlowData, 'relationEdge'>;

const RELATION_STYLE: Record<
  RelationType,
  { stroke: string; dashArray?: string; label: string; textTone: string }
> = {
  hierarchical: {
    stroke: '#334155',
    label: 'Hierarkis',
    textTone: 'text-slate-700 border-slate-300 bg-white',
  },
  contribution: {
    stroke: '#0D9488',
    label: 'Kontribusi',
    textTone: 'text-teal-800 border-teal-300 bg-teal-50',
  },
  prerequisite: {
    stroke: '#7C3AED',
    dashArray: '5 3',
    label: 'Prasyarat',
    textTone: 'text-violet-800 border-violet-300 bg-violet-50',
  },
  crosscutting: {
    stroke: '#D97706',
    dashArray: '6 4',
    label: 'Lintas Bidang',
    textTone: 'text-amber-800 border-amber-300 bg-amber-50',
  },
  supporting: {
    stroke: '#0284C7',
    dashArray: '3 3',
    label: 'Pendukung',
    textTone: 'text-sky-800 border-sky-300 bg-sky-50',
  },
};

export function RelationEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<RelationFlowEdge>) {
  const relation = data?.relation;
  const relType: RelationType = relation?.relationType ?? 'hierarchical';
  const styleCfg = RELATION_STYLE[relType];

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: selected ? '#0F2547' : styleCfg.stroke,
          strokeWidth: selected ? 2.6 : relType === 'crosscutting' ? 2 : 1.75,
          strokeDasharray: styleCfg.dashArray,
        }}
      />
      {relation && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                data?.onSelectEdge(relation);
              }}
              className={`px-2 py-0.5 text-[10px] font-semibold rounded border shadow-xs transition-transform hover:scale-105 whitespace-nowrap ${
                selected ? 'ring-2 ring-[#0F2547]/30 ' : ''
              }${styleCfg.textTone}`}
              title={
                relation.explanation
                  ? `${styleCfg.label}: ${relation.explanation}`
                  : `Klik untuk edit atau hapus relasi ${styleCfg.label}`
              }
            >
              {styleCfg.label}
            </button>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
