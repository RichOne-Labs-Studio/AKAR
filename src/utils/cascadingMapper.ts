import {
  AnnualTarget,
  CascadingEntry,
  Indicator,
  PerformanceLevelNumber,
  PerformanceNode,
} from '../types/models';

export interface CascadingLevelSpec {
  goalLabel: string;
  indLabel: string;
  nomLabel: string | null;
}

export function getCascadingLevelSpec(
  level: PerformanceLevelNumber
): CascadingLevelSpec {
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

/**
 * Menyelesaikan nama Program (L3), Kegiatan (L4), atau Sub Kegiatan (L5)
 * dari atribut simpul maupun entri matriks Cascading yang tertaut.
 */
export function resolveNodeNomenclature(
  node: PerformanceNode,
  cascadingEntries: CascadingEntry[]
): string {
  const direct = (node.nomenclatureName ?? '').trim();
  if (direct) return direct;

  const matching = cascadingEntries.find((c) => c.nodeId === node.id);
  if (!matching) return '';

  if (node.level === 3) return matching.programName.trim();
  if (node.level === 4) return matching.activityName.trim();
  if (node.level === 5) return matching.subActivityName.trim();
  return '';
}

/**
 * Menyelesaikan daftar indikator lengkap untuk sebuah simpul, termasuk
 * nilai target awal/tahun pertama bila tersedia (dipakai pada output Cascading L5).
 */
export function resolveNodeIndicatorRows(
  node: PerformanceNode,
  indicators: Indicator[],
  targets: AnnualTarget[],
  preferredYear?: number
): Array<{ name: string; unit?: string; targetText?: string }> {
  const nodeInds = indicators.filter((i) => node.indicatorIds.includes(i.id));
  return nodeInds.map((ind) => {
    const cleanUnit = ind.unit && ind.unit !== '-' ? ind.unit : '';
    let targetText: string | undefined;

    if (node.level === 5) {
      const indTargets = targets
        .filter((t) => t.indicatorId === ind.id && (t.nodeId === node.id || !t.nodeId))
        .sort((a, b) => a.year - b.year);
      const picked =
        (preferredYear ? indTargets.find((t) => t.year === preferredYear) : undefined) ??
        indTargets[0];
      if (picked && picked.targetValue.trim()) {
        const tUnit = picked.unit && picked.unit !== '-' ? picked.unit : cleanUnit;
        targetText = tUnit ? `${picked.targetValue.trim()} ${tUnit}` : picked.targetValue.trim();
      }
    }

    return {
      name: ind.name,
      unit: cleanUnit,
      targetText,
    };
  });
}
