import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { getLevelConfig } from '../constants/defaultLevels';
import { PosterOutputType, ProjectBundle } from '../types/models';
import {
  getCascadingLevelSpec,
  resolveNodeIndicatorRows,
  resolveNodeNomenclature,
} from './cascadingMapper';
import { getEffectiveValidationStatus, runProjectValidation } from './validationEngine';

function safeSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);
}

export async function exportFlowViewportToPng(
  viewportElement: HTMLElement,
  projectName: string
): Promise<void> {
  const dataUrl = await toPng(viewportElement, {
    backgroundColor: '#f8fafc',
    pixelRatio: 2.5,
    cacheBust: true,
    filter: (domNode) => {
      if (domNode instanceof HTMLElement) {
        if (
          domNode.classList.contains('react-flow__controls') ||
          domNode.classList.contains('react-flow__minimap') ||
          domNode.dataset.exportIgnore === 'true'
        ) {
          return false;
        }
      }
      return true;
    },
  });

  const link = document.createElement('a');
  link.download = `pohon-kinerja-${safeSlug(projectName)}.png`;
  link.href = dataUrl;
  link.click();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Mengekspor Pohon Kinerja menjadi PDF vektor (A3 Landscape atau A4)
 * agar teks simpul dan warna level tidak terpotong saat dicetak.
 */
export function exportProjectToPdf(
  bundle: ProjectBundle,
  format: 'a3' | 'a4'
): void {
  const orientation = 'landscape';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  // Header band
  doc.setFillColor(15, 37, 71);
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('AKAR — ANALISIS KINERJA DAN ARSITEKTUR PERENCANAAN', margin, 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `${bundle.project.organizationName} | ${bundle.project.name} (${bundle.project.startYear}–${bundle.project.endYear})`,
    margin,
    16.5
  );

  if (bundle.project.isDemo) {
    doc.setFont('helvetica', 'bold');
    doc.text('DATA ILUSTRATIF (BUKAN DOKUMEN RESMI)', pageWidth - margin, 9.5, {
      align: 'right',
    });
  }

  // Disclaimer line
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.text(
    'Catatan: Mengadopsi struktur 5 level kinerja referensi JAPATI sebagai produk mandiri (bukan aplikasi resmi Pemprov Jawa Barat).',
    margin,
    27
  );

  // Legend row
  let legendX = margin;
  const legendY = 31;
  for (const cfg of bundle.project.levelConfigs) {
    const [r, g, b] = hexToRgb(cfg.color);
    doc.setFillColor(r, g, b);
    doc.rect(legendX, legendY, 4, 4, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const lbl = `L${cfg.level}: ${cfg.outcomeCategory}`;
    doc.text(lbl, legendX + 5.5, legendY + 3.2);
    legendX += doc.getTextWidth(lbl) + 12;
  }

  // Draw clean structured tree levels (grouped by level 1..5 on canvas)
  const nodes = bundle.nodes;
  if (nodes.length > 0) {
    const minX = Math.min(...nodes.map((n) => n.position.x));
    const maxX = Math.max(...nodes.map((n) => n.position.x + 300));
    const minY = Math.min(...nodes.map((n) => n.position.y));
    const maxY = Math.max(...nodes.map((n) => n.position.y + 180));

    const treeSpanW = Math.max(maxX - minX, 320);
    const treeSpanH = Math.max(maxY - minY, 220);

    const drawAreaX = margin;
    const drawAreaY = 39;
    const drawAreaW = pageWidth - margin * 2;
    const drawAreaH = pageHeight - drawAreaY - 14;

    const scale = Math.min(drawAreaW / treeSpanW, drawAreaH / treeSpanH, 0.24);
    const boxW = Math.max(300 * scale, format === 'a3' ? 54 : 38);
    const boxH = Math.max(165 * scale, format === 'a3' ? 28 : 22);

    // Recompute scaled positions so boxes never clip outside page
    const effectiveScaleX = (drawAreaW - boxW) / Math.max(treeSpanW - 300, 1);
    const effectiveScaleY = (drawAreaH - boxH) / Math.max(treeSpanH - 180, 1);

    const posMap = new Map<string, { x: number; y: number }>();
    for (const node of nodes) {
      const nx =
        treeSpanW <= 320
          ? drawAreaX + (drawAreaW - boxW) / 2
          : drawAreaX + (node.position.x - minX) * Math.min(effectiveScaleX, scale);
      const ny =
        treeSpanH <= 220
          ? drawAreaY + (drawAreaH - boxH) / 2
          : drawAreaY + (node.position.y - minY) * Math.min(effectiveScaleY, scale);
      posMap.set(node.id, { x: nx, y: ny });
    }

    // Draw edges first
    for (const rel of bundle.relations) {
      const p1 = posMap.get(rel.sourceNodeId);
      const p2 = posMap.get(rel.targetNodeId);
      if (!p1 || !p2) continue;

      if (rel.relationType === 'crosscutting') {
        doc.setDrawColor(217, 119, 6);
        doc.setLineDashPattern([2, 1.5], 0);
      } else if (rel.relationType === 'supporting') {
        doc.setDrawColor(2, 132, 199);
        doc.setLineDashPattern([1, 1], 0);
      } else {
        doc.setDrawColor(71, 85, 105);
        doc.setLineDashPattern([], 0);
      }
      doc.setLineWidth(0.45);
      const x1 = p1.x + boxW / 2;
      const y1 = p1.y + boxH;
      const x2 = p2.x + boxW / 2;
      const y2 = p2.y;
      const midY = (y1 + y2) / 2;
      doc.line(x1, y1, x1, midY);
      doc.line(x1, midY, x2, midY);
      doc.line(x2, midY, x2, y2);
    }
    doc.setLineDashPattern([], 0);

    // Draw node cards with full wrapped text (never clipped)
    for (const node of nodes) {
      const pos = posMap.get(node.id);
      if (!pos) continue;
      const cfg = getLevelConfig(bundle.project.levelConfigs, node.level);
      const [r, g, b] = hexToRgb(cfg.color);

      // Card background & border
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(pos.x, pos.y, boxW, boxH, 1.5, 1.5, 'FD');

      // Top color header strip
      doc.setFillColor(r, g, b);
      doc.rect(pos.x, pos.y, boxW, 5.2, 'F');

      const [tr, tg, tb] = hexToRgb(cfg.textColor);
      doc.setTextColor(tr, tg, tb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(format === 'a3' ? 6.8 : 5.8);
      doc.text(`LEVEL ${node.level} · ${cfg.outcomeCategory}`, pos.x + 2, pos.y + 3.6, {
        maxWidth: boxW - 4,
      });

      // Node title wrapped cleanly
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(format === 'a3' ? 7 : 5.8);
      const titleLines = doc.splitTextToSize(node.title, boxW - 4);
      const maxTitleLines = format === 'a3' ? 4 : 3;
      doc.text(titleLines.slice(0, maxTitleLines), pos.x + 2, pos.y + 9);

      // Indicator & responsible footer
      const primaryInd = bundle.indicators.find((i) => node.indicatorIds.includes(i.id));
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(format === 'a3' ? 5.8 : 5);
      doc.setTextColor(71, 85, 105);
      const indText = primaryInd ? `IK: ${primaryInd.name}` : 'IK: Belum diisi';
      const indLines = doc.splitTextToSize(indText, boxW - 4);
      doc.text(indLines.slice(0, 1), pos.x + 2, pos.y + boxH - 4.8);
      const pjText = `PJ: ${node.responsible || '-'}`;
      doc.text(pjText, pos.x + 2, pos.y + boxH - 1.8, { maxWidth: boxW - 4 });
    }
  }

  // Page 2+: Detailed Node & Indicator Table so zero text is ever truncated
  doc.addPage(format, orientation);
  doc.setFillColor(15, 37, 71);
  doc.rect(0, 0, pageWidth, 16, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('LAMPIRAN RINCIAN SIMPUL KINERJA & INDIKATOR', margin, 10.5);

  let cursorY = 24;
  const colWidths =
    format === 'a3'
      ? [18, 38, 105, 95, 65, 75]
      : [15, 32, 72, 65, 42, 46];

  const drawTableHeader = (y: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, colWidths.reduce((a, b) => a + b, 0), 8, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const headers = ['Level', 'Kategori', 'Rumusan Hasil Kinerja', 'Indikator Utama', 'Penanggung Jawab', 'Sumber & Catatan'];
    let cx = margin + 2;
    headers.forEach((h, idx) => {
      doc.text(h, cx, y + 5.2);
      cx += colWidths[idx];
    });
    return y + 8;
  };

  cursorY = drawTableHeader(cursorY);

  const sortedNodes = [...bundle.nodes].sort((a, b) => a.level - b.level);
  for (const node of sortedNodes) {
    const cfg = getLevelConfig(bundle.project.levelConfigs, node.level);
    const nodeInds = bundle.indicators.filter((i) => node.indicatorIds.includes(i.id));
    const indNames = nodeInds.map((i) => `${i.name} (${i.unit})`).join('; ') || '-';
    const srcText =
      node.sourceReferences.map((s) => `${s.documentTitle} [${s.pageOrSheet}]`).join('; ') || '-';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    const titleLines = doc.splitTextToSize(node.title, colWidths[2] - 4);
    const indLines = doc.splitTextToSize(indNames, colWidths[3] - 4);
    const respLines = doc.splitTextToSize(node.responsible || '-', colWidths[4] - 4);
    const srcLines = doc.splitTextToSize(srcText, colWidths[5] - 4);

    const maxLines = Math.max(titleLines.length, indLines.length, respLines.length, srcLines.length, 1);
    const rowH = maxLines * 3.8 + 4;

    if (cursorY + rowH > pageHeight - 12) {
      doc.addPage(format, orientation);
      cursorY = drawTableHeader(14);
    }

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, cursorY, colWidths.reduce((a, b) => a + b, 0), rowH);

    const [r, g, b] = hexToRgb(cfg.color);
    doc.setFillColor(r, g, b);
    doc.rect(margin + 2, cursorY + 2.5, 11, 4.5, 'F');
    const [tr, tg, tb] = hexToRgb(cfg.textColor);
    doc.setTextColor(tr, tg, tb);
    doc.setFont('helvetica', 'bold');
    doc.text(`L${node.level}`, margin + 4.5, cursorY + 5.7);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    let cx = margin + colWidths[0] + 2;
    doc.text(doc.splitTextToSize(cfg.outcomeCategory, colWidths[1] - 4), cx, cursorY + 5);
    cx += colWidths[1];
    doc.text(titleLines, cx, cursorY + 5);
    cx += colWidths[2];
    doc.text(indLines, cx, cursorY + 5);
    cx += colWidths[3];
    doc.text(respLines, cx, cursorY + 5);
    cx += colWidths[4];
    doc.text(srcLines, cx, cursorY + 5);

    cursorY += rowH;
  }

  doc.save(`pohon-kinerja-${safeSlug(bundle.project.name)}-${format.toUpperCase()}.pdf`);
}

/**
 * Mengekspor Pohon Kinerja atau Cascading menjadi 1 halaman Poster Vektor
 * (ukuran menyesuaikan diagram): judul OPD di tengah atas, kotak warna penuh 5 level,
 * seluruh indikator (dan Program/Kegiatan/Sub Kegiatan untuk output Cascading),
 * cabang Level 5 bertumpuk vertikal, kotak Cross Cut, dan blok tanda tangan kanan bawah.
 */
export function exportProjectToPosterPdf(
  bundle: ProjectBundle,
  outputType: PosterOutputType = 'pohon_kinerja'
): void {
  const nodes = bundle.nodes;
  const relations = bundle.relations;
  const indicators = bundle.indicators;
  const isCascading = outputType === 'cascading';

  // Temporary doc solely for exact text wrapping & height measurements
  const measDoc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });

  const BOX_W = isCascading ? 68 : 62;
  const H_GAP = 8;
  const V_GAP = 14;
  const STACK_GAP = 5.5;
  const MARGIN = 18;
  const HEADER_H = 34;

  interface MeasuredNode {
    id: string;
    titleLines: string[];
    indicatorBlocks: string[][];
    nomenclatureLines: string[];
    pengampuLines: string[];
    crossCutBlocks: string[][];
    boxH: number;
    crossCutTotalH: number;
  }

  const measured = new Map<string, MeasuredNode>();
  for (const node of nodes) {
    const indRows = resolveNodeIndicatorRows(
      node,
      indicators,
      bundle.targets,
      bundle.project.startYear
    );

    if (isCascading) {
      const spec = getCascadingLevelSpec(node.level);
      const nom = resolveNodeNomenclature(node, bundle.cascading);

      measDoc.setFont('helvetica', 'bold');
      measDoc.setFontSize(6.6);
      const titleLines = measDoc.splitTextToSize(
        `${spec.goalLabel} : ${node.title}`,
        BOX_W - 6
      ) as string[];

      measDoc.setFont('helvetica', 'normal');
      measDoc.setFontSize(6.0);
      const indicatorBlocks: string[][] = [];
      indicatorBlocks.push(
        measDoc.splitTextToSize(`${spec.indLabel} :`, BOX_W - 6) as string[]
      );
      if (indRows.length > 0) {
        for (const row of indRows) {
          const suffix = row.targetText
            ? ` (${row.targetText})`
            : row.unit
            ? ` (${row.unit})`
            : '';
          const prefix = indRows.length > 1 ? '- ' : '';
          indicatorBlocks.push(
            measDoc.splitTextToSize(`${prefix}${row.name}${suffix}`, BOX_W - 6) as string[]
          );
        }
      } else {
        indicatorBlocks.push(['Belum ada indikator']);
      }

      measDoc.setFontSize(6.0);
      const nomenclatureLines = spec.nomLabel
        ? (measDoc.splitTextToSize(
            `${spec.nomLabel} : ${nom || '-'}`,
            BOX_W - 6
          ) as string[])
        : [];

      measDoc.setFontSize(5.7);
      const pengampuLines = measDoc.splitTextToSize(
        `Pengampu : ${node.responsible || '-'}`,
        BOX_W - 6
      ) as string[];

      const titleH = Math.max(1, titleLines.length) * 3.1;
      const indsH = indicatorBlocks.reduce((s, blk) => s + blk.length * 2.8 + 0.9, 0);
      const nomH = nomenclatureLines.length > 0 ? nomenclatureLines.length * 2.8 + 1.8 : 0;
      const pengampuH = pengampuLines.length * 2.6 + 2;
      const boxH = Math.max(24, 3.5 + titleH + 2.4 + indsH + nomH + pengampuH + 2.5);

      const crossCutBlocks: string[][] = [];
      let crossCutTotalH = 0;
      for (const cc of node.externalCrossCuttingNotes ?? []) {
        measDoc.setFontSize(5.7);
        const ccLines = measDoc.splitTextToSize(`${cc} · Cross Cut`, BOX_W - 9) as string[];
        crossCutBlocks.push(ccLines);
        crossCutTotalH += ccLines.length * 2.7 + 4.5;
      }

      measured.set(node.id, {
        id: node.id,
        titleLines,
        indicatorBlocks,
        nomenclatureLines,
        pengampuLines,
        crossCutBlocks,
        boxH,
        crossCutTotalH,
      });
    } else {
      measDoc.setFont('helvetica', 'bold');
      measDoc.setFontSize(7.2);
      const titleLines = measDoc.splitTextToSize(node.title, BOX_W - 6) as string[];

      measDoc.setFont('helvetica', 'normal');
      measDoc.setFontSize(6.3);
      const indicatorBlocks: string[][] =
        indRows.length > 0
          ? indRows.map(
              (ind) =>
                measDoc.splitTextToSize(
                  `${ind.name}${ind.unit ? ` (${ind.unit})` : ''}`,
                  BOX_W - 6
                ) as string[]
            )
          : [['Belum ada indikator']];

      measDoc.setFontSize(5.8);
      const pengampuLines = node.responsible
        ? (measDoc.splitTextToSize(`Pengampu : ${node.responsible}`, BOX_W - 6) as string[])
        : [];

      const titleH = Math.max(1, titleLines.length) * 3.3;
      const indsH = indicatorBlocks.reduce((s, blk) => s + blk.length * 2.9 + 1.2, 0);
      const pengampuH = pengampuLines.length > 0 ? pengampuLines.length * 2.7 + 2 : 0;
      const boxH = Math.max(20, 3.5 + titleH + 3 + indsH + pengampuH + 2.5);

      const crossCutBlocks: string[][] = [];
      let crossCutTotalH = 0;
      for (const cc of node.externalCrossCuttingNotes ?? []) {
        measDoc.setFontSize(5.8);
        const ccLines = measDoc.splitTextToSize(`Cross Cut · ${cc}`, BOX_W - 9) as string[];
        crossCutBlocks.push(ccLines);
        crossCutTotalH += ccLines.length * 2.7 + 4.5;
      }

      measured.set(node.id, {
        id: node.id,
        titleLines,
        indicatorBlocks,
        nomenclatureLines: [],
        pengampuLines,
        crossCutBlocks,
        boxH,
        crossCutTotalH,
      });
    }
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const primaryChildren = new Map<string, string[]>();
  const hasPrimaryParent = new Set<string>();
  const treeEdgeKeys = new Set<string>();

  const sortedRels = [...relations].sort((a, b) => {
    const score = (t: string) =>
      t === 'hierarchical' ? 0 : t === 'contribution' ? 1 : 2;
    return score(a.relationType) - score(b.relationType);
  });

  for (const rel of sortedRels) {
    const src = nodeMap.get(rel.sourceNodeId);
    const tgt = nodeMap.get(rel.targetNodeId);
    if (!src || !tgt || src.id === tgt.id) continue;
    if (src.level >= tgt.level) continue;
    if (hasPrimaryParent.has(tgt.id)) continue;

    hasPrimaryParent.add(tgt.id);
    const list = primaryChildren.get(src.id) ?? [];
    list.push(tgt.id);
    primaryChildren.set(src.id, list);
    treeEdgeKeys.add(`${rel.sourceNodeId}->${rel.targetNodeId}`);
  }

  const roots = nodes
    .filter((n) => !hasPrimaryParent.has(n.id))
    .sort((a, b) => a.level - b.level || a.position.x - b.position.x);

  const isVerticalLeafStack = (parentId: string): boolean => {
    const kids = primaryChildren.get(parentId) ?? [];
    if (kids.length < 2) return false;
    return kids.every((cid) => {
      const child = nodeMap.get(cid);
      const grandKids = primaryChildren.get(cid) ?? [];
      return child?.level === 5 && grandKids.length === 0;
    });
  };

  const widthMemo = new Map<string, number>();
  const measureWidth = (id: string, visiting = new Set<string>()): number => {
    if (widthMemo.has(id)) return widthMemo.get(id)!;
    if (visiting.has(id)) return BOX_W;
    visiting.add(id);

    const kids = primaryChildren.get(id) ?? [];
    let w = BOX_W;
    if (kids.length > 0) {
      if (isVerticalLeafStack(id)) {
        w = BOX_W + 7; // room for left vertical spine line
      } else {
        const sum = kids.reduce((acc, cid) => acc + measureWidth(cid, visiting), 0);
        w = Math.max(BOX_W, sum + H_GAP * (kids.length - 1));
      }
    }
    visiting.delete(id);
    widthMemo.set(id, w);
    return w;
  };

  // Compute Y per level based on max boxH in each level 1..4
  const maxLevelH: Record<number, number> = { 1: 24, 2: 24, 3: 24, 4: 24, 5: 24 };
  for (const n of nodes) {
    const m = measured.get(n.id);
    if (m) {
      maxLevelH[n.level] = Math.max(
        maxLevelH[n.level] ?? 24,
        m.boxH + (n.level < 5 ? m.crossCutTotalH : 0)
      );
    }
  }
  const levelY: Record<number, number> = { 1: MARGIN + HEADER_H };
  for (let lvl = 2; lvl <= 5; lvl++) {
    levelY[lvl] = levelY[lvl - 1] + maxLevelH[lvl - 1] + V_GAP;
  }

  const posMap = new Map<string, { x: number; y: number; h: number }>();
  const stackParentKids = new Map<string, string[]>();

  const placeSubtree = (id: string, leftX: number) => {
    const node = nodeMap.get(id);
    const m = measured.get(id);
    if (!node || !m || posMap.has(id)) return;

    const subW = measureWidth(id);
    const x = leftX + (subW - BOX_W) / 2;
    const y = levelY[node.level] ?? MARGIN + HEADER_H;
    posMap.set(id, { x, y, h: m.boxH });

    const kids = primaryChildren.get(id) ?? [];
    if (kids.length === 0) return;

    if (isVerticalLeafStack(id)) {
      stackParentKids.set(id, kids);
      let curY = y + m.boxH + V_GAP;
      const stackX = leftX + 6;
      for (const cid of kids) {
        const cm = measured.get(cid);
        const ch = cm?.boxH ?? 24;
        posMap.set(cid, { x: stackX, y: curY, h: ch });
        curY += ch + (cm?.crossCutTotalH ?? 0) + STACK_GAP;
      }
    } else {
      let cursorX = leftX;
      for (const cid of kids) {
        const kw = measureWidth(cid);
        placeSubtree(cid, cursorX);
        cursorX += kw + H_GAP;
      }
    }
  };

  let rootX = MARGIN;
  for (const r of roots) {
    const rw = measureWidth(r.id);
    placeSubtree(r.id, rootX);
    rootX += rw + H_GAP * 2;
  }

  // Fallback for any disconnected/cyclic nodes not yet placed
  for (const n of nodes) {
    if (!posMap.has(n.id)) {
      const m = measured.get(n.id);
      posMap.set(n.id, {
        x: rootX,
        y: levelY[n.level] ?? MARGIN + HEADER_H,
        h: m?.boxH ?? 24,
      });
      rootX += BOX_W + H_GAP;
    }
  }

  let maxRight = MARGIN + 260;
  let maxBottom = MARGIN + HEADER_H + 120;
  for (const [id, p] of posMap.entries()) {
    const m = measured.get(id);
    maxRight = Math.max(maxRight, p.x + BOX_W);
    maxBottom = Math.max(maxBottom, p.y + p.h + (m?.crossCutTotalH ?? 0));
  }

  const SIGNATORY_H = 42;
  const posterW = Math.min(4800, Math.max(420, Math.ceil(maxRight + MARGIN)));
  const posterH = Math.min(3200, Math.max(297, Math.ceil(maxBottom + SIGNATORY_H + MARGIN)));

  const doc = new jsPDF({
    orientation: posterW >= posterH ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [posterW, posterH],
  });

  // White background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, posterW, posterH, 'F');

  // Centered Header Block (matching DKP3 PDF example)
  const centerX = posterW / 2;
  const yearLabel =
    bundle.project.endYear > bundle.project.startYear
      ? `TAHUN ${bundle.project.startYear}–${bundle.project.endYear}`
      : `TAHUN ${bundle.project.startYear}`;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(isCascading ? 'CASCADING' : 'POHON KINERJA', centerX, MARGIN + 4, {
    align: 'center',
  });
  doc.setFontSize(10.5);
  doc.text(bundle.organization.name.toUpperCase(), centerX, MARGIN + 10, {
    align: 'center',
  });
  doc.setFontSize(9.5);
  doc.text(bundle.organization.regionName.toUpperCase(), centerX, MARGIN + 15.5, {
    align: 'center',
  });
  doc.text(yearLabel, centerX, MARGIN + 21, { align: 'center' });

  // 1. Draw orthogonal hierarchical bus connectors
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.38);
  doc.setLineDashPattern([], 0);

  for (const [parentId, kids] of primaryChildren.entries()) {
    const pPos = posMap.get(parentId);
    if (!pPos || kids.length === 0) continue;

    if (stackParentKids.has(parentId)) {
      // Vertical spine connector for stacked Level 5 leaves
      const parentCenterX = pPos.x + BOX_W / 2;
      const parentBottomY = pPos.y + pPos.h;
      const firstChild = posMap.get(kids[0])!;
      const spineX = firstChild.x - 4;
      const dropY = parentBottomY + V_GAP * 0.45;
      const lastChild = posMap.get(kids[kids.length - 1])!;
      const lastMidY = lastChild.y + lastChild.h / 2;

      doc.line(parentCenterX, parentBottomY, parentCenterX, dropY);
      doc.line(parentCenterX, dropY, spineX, dropY);
      doc.line(spineX, dropY, spineX, lastMidY);

      for (const cid of kids) {
        const cPos = posMap.get(cid);
        if (!cPos) continue;
        const midY = cPos.y + cPos.h / 2;
        doc.line(spineX, midY, cPos.x, midY);
      }
    } else {
      const parentCenterX = pPos.x + BOX_W / 2;
      const parentBottomY = pPos.y + pPos.h;
      const childPositions = kids
        .map((cid) => posMap.get(cid))
        .filter((p): p is { x: number; y: number; h: number } => Boolean(p));
      if (childPositions.length === 0) continue;

      const busY = parentBottomY + V_GAP * 0.48;
      doc.line(parentCenterX, parentBottomY, parentCenterX, busY);

      const childCenters = childPositions.map((cp) => cp.x + BOX_W / 2);
      const minCX = Math.min(...childCenters, parentCenterX);
      const maxCX = Math.max(...childCenters, parentCenterX);
      doc.line(minCX, busY, maxCX, busY);

      for (const cp of childPositions) {
        const cx = cp.x + BOX_W / 2;
        doc.line(cx, busY, cx, cp.y);
      }
    }
  }

  // 2. Draw non-tree relations (crosscutting / prerequisite / supporting)
  for (const rel of relations) {
    const key = `${rel.sourceNodeId}->${rel.targetNodeId}`;
    if (treeEdgeKeys.has(key)) continue;
    const p1 = posMap.get(rel.sourceNodeId);
    const p2 = posMap.get(rel.targetNodeId);
    if (!p1 || !p2) continue;

    if (rel.relationType === 'crosscutting') {
      doc.setDrawColor(217, 119, 6);
      doc.setLineDashPattern([2, 1.5], 0);
    } else if (rel.relationType === 'prerequisite') {
      doc.setDrawColor(124, 58, 237);
      doc.setLineDashPattern([1.5, 1], 0);
    } else {
      doc.setDrawColor(2, 132, 199);
      doc.setLineDashPattern([1, 1], 0);
    }
    doc.setLineWidth(0.32);
    doc.line(p1.x + BOX_W / 2, p1.y + p1.h, p2.x + BOX_W / 2, p2.y);
  }
  doc.setLineDashPattern([], 0);

  // 3. Draw solid colored boxes + all indicators + Cross Cut boxes
  for (const node of nodes) {
    const pos = posMap.get(node.id);
    const m = measured.get(node.id);
    if (!pos || !m) continue;

    const cfg = getLevelConfig(bundle.project.levelConfigs, node.level);
    const [r, g, b] = hexToRgb(cfg.color);
    const [tr, tg, tb] = hexToRgb(cfg.textColor);

    doc.setFillColor(r, g, b);
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.35);
    doc.roundedRect(pos.x, pos.y, BOX_W, pos.h, 1.5, 1.5, 'FD');

    let curY = pos.y + 4.8;
    const boxCenterX = pos.x + BOX_W / 2;

    doc.setTextColor(tr, tg, tb);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isCascading ? 6.6 : 7.2);
    doc.text(m.titleLines, boxCenterX, curY, { align: 'center' });
    curY += m.titleLines.length * (isCascading ? 3.1 : 3.3) + 0.8;

    // Hairline divider inside colored box
    doc.setDrawColor(tr, tg, tb);
    doc.setLineWidth(0.2);
    doc.line(pos.x + 3, curY, pos.x + BOX_W - 3, curY);
    curY += 2.6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isCascading ? 6.0 : 6.3);
    for (const blk of m.indicatorBlocks) {
      doc.text(blk, boxCenterX, curY, { align: 'center' });
      curY += blk.length * (isCascading ? 2.8 : 2.9) + (isCascading ? 0.9 : 1.2);
    }

    if (m.nomenclatureLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.0);
      doc.text(m.nomenclatureLines, boxCenterX, curY + 0.3, { align: 'center' });
      curY += m.nomenclatureLines.length * 2.8 + 1.5;
    }

    if (m.pengampuLines.length > 0) {
      doc.setFontSize(isCascading ? 5.7 : 5.8);
      doc.text(m.pengampuLines, boxCenterX, curY + 0.5, { align: 'center' });
    }

    // External Cross Cut Boxes attached under node
    if (m.crossCutBlocks.length > 0) {
      let ccY = pos.y + pos.h + 2;
      const ccX = pos.x + 4;
      const ccW = BOX_W - 4;
      for (const ccLines of m.crossCutBlocks) {
        const ccH = ccLines.length * 2.7 + 3;
        doc.setDrawColor(71, 85, 105);
        doc.setLineDashPattern([1, 1], 0);
        doc.line(pos.x + 2, pos.y + pos.h, pos.x + 2, ccY + ccH / 2);
        doc.line(pos.x + 2, ccY + ccH / 2, ccX, ccY + ccH / 2);
        doc.setLineDashPattern([], 0);

        doc.setFillColor(255, 255, 255);
        doc.roundedRect(ccX, ccY, ccW, ccH, 1, 1, 'FD');
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.8);
        doc.text(ccLines, ccX + ccW / 2, ccY + 3.2, { align: 'center' });
        ccY += ccH + 1.5;
      }
    }
  }

  // 4. Official Signatory Block in bottom-right corner
  const sig = bundle.project.posterSignatory;
  const sigCityDate =
    sig?.cityDate ||
    `${bundle.organization.regionName}, ${new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })}`;
  const sigRole =
    sig?.roleTitle || `KEPALA ${bundle.organization.name.toUpperCase()}`;
  const sigName = sig?.signerName || bundle.organization.headOfAgency || '-';
  const sigNip = sig?.signerNip || bundle.organization.headNip || '-';

  const sigCenterX = posterW - MARGIN - 45;
  const sigStartY = maxBottom + 10;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(sigCityDate, sigCenterX, sigStartY, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  const roleLines = doc.splitTextToSize(sigRole, 82) as string[];
  doc.text(roleLines, sigCenterX, sigStartY + 4.5, { align: 'center' });

  const nameY = sigStartY + 4.5 + roleLines.length * 3.6 + 14;
  doc.text(sigName, sigCenterX, nameY, { align: 'center' });
  const nameW = doc.getTextWidth(sigName);
  doc.setLineWidth(0.25);
  doc.line(sigCenterX - nameW / 2, nameY + 0.8, sigCenterX + nameW / 2, nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(`NIP. ${sigNip}`, sigCenterX, nameY + 4.5, { align: 'center' });

  // Quiet bottom-left independent builder notice
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.5);
  doc.text(
    'Disusun menggunakan POHON KINERJA OPD (Produk Mandiri, mengadopsi 5 level referensi JAPATI).',
    MARGIN,
    posterH - 6
  );

  const filePrefix = isCascading ? 'cascading-poster' : 'pohon-kinerja-poster';
  doc.save(`${filePrefix}-${safeSlug(bundle.project.name)}.pdf`);
}

export function exportProjectToExcel(bundle: ProjectBundle): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Ringkasan Proyek
  const summaryRows = [
    ['AKAR — LAPORAN EXCEL'],
    ['Nama Proyek', bundle.project.name],
    ['Perangkat Daerah', bundle.project.organizationName],
    ['Periode Perencanaan', `${bundle.project.startYear} - ${bundle.project.endYear}`],
    ['Status Penyusunan', bundle.project.status],
    ['Sifat Data', bundle.project.isDemo ? 'DATA ILUSTRATIF (Contoh Simulasi)' : 'Data Kerja OPD'],
    ['Deskripsi', bundle.project.description],
    ['Jumlah Simpul', bundle.nodes.length],
    ['Jumlah Relasi', bundle.relations.length],
    ['Jumlah Indikator', bundle.indicators.length],
    ['Jumlah Entri Cascading', bundle.cascading.length],
    ['Tanggal Ekspor', new Date().toISOString()],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Proyek');

  // Sheet 2: Simpul Kinerja
  const nodeRows = bundle.nodes
    .sort((a, b) => a.level - b.level)
    .map((n) => {
      const cfg = getLevelConfig(bundle.project.levelConfigs, n.level);
      const inds = bundle.indicators.filter((i) => n.indicatorIds.includes(i.id));
      return {
        ID_Simpul: n.id,
        Level: `Level ${n.level}`,
        Jenis_Kinerja: cfg.outcomeCategory,
        Rumusan_Hasil_Kinerja: n.title,
        Deskripsi: n.description,
        Penanggung_Jawab: n.responsible || '-',
        Indikator_Terkait: inds.map((i) => `${i.name} [${i.unit}]`).join(' | ') || '-',
        Sumber_Dokumen:
          n.sourceReferences.map((s) => `${s.documentTitle} (${s.pageOrSheet})`).join(' | ') || '-',
        Status_Verifikasi: n.verificationStatus,
        Catatan_Analisis: n.analysisNotes || '-',
      };
    });
  const wsNodes = XLSX.utils.json_to_sheet(nodeRows);
  XLSX.utils.book_append_sheet(wb, wsNodes, 'Simpul Kinerja');

  // Sheet 3: Relasi Pohon
  const nodeTitleMap = new Map(bundle.nodes.map((n) => [n.id, n]));
  const relRows = bundle.relations.map((r) => {
    const src = nodeTitleMap.get(r.sourceNodeId);
    const tgt = nodeTitleMap.get(r.targetNodeId);
    return {
      ID_Relasi: r.id,
      Tipe_Relasi: r.relationType,
      Level_Induk: src ? `L${src.level}` : '-',
      Simpul_Induk: src ? src.title : r.sourceNodeId,
      Level_Anak: tgt ? `L${tgt.level}` : '-',
      Simpul_Anak: tgt ? tgt.title : r.targetNodeId,
      Penjelasan_Kontribusi: r.explanation || '-',
    };
  });
  const wsRels = XLSX.utils.json_to_sheet(relRows);
  XLSX.utils.book_append_sheet(wb, wsRels, 'Relasi Pohon');

  // Sheet 4: Kamus Indikator & Target
  const years: number[] = [];
  for (let y = bundle.project.startYear; y <= bundle.project.endYear; y++) {
    years.push(y);
  }
  const indRows = bundle.indicators.map((ind) => {
    const row: Record<string, string | number> = {
      ID_Indikator: ind.id,
      Nama_Indikator: ind.name,
      Jenis: ind.indicatorType,
      Satuan: ind.unit,
      Baseline: ind.baseline,
      Definisi_Operasional: ind.operationalDefinition,
      Formula: ind.formula,
      Sumber_Data: ind.dataSource,
      Penanggung_Jawab: ind.responsible,
    };
    for (const yr of years) {
      const t = bundle.targets.find((item) => item.indicatorId === ind.id && item.year === yr);
      row[`Target_${yr}`] = t ? `${t.targetValue} ${t.unit}` : '-';
    }
    return row;
  });
  const wsInds = XLSX.utils.json_to_sheet(indRows);
  XLSX.utils.book_append_sheet(wb, wsInds, 'Kamus Indikator');

  // Sheet 5: Cascading
  const casRows = bundle.cascading.map((c) => {
    const node = nodeTitleMap.get(c.nodeId);
    return {
      Level_Pohon: `Level ${c.level}`,
      Simpul_Terkait: node ? node.title : c.nodeId,
      Sasaran_Strategis: c.strategicGoal,
      Program: c.programName,
      Kegiatan: c.activityName,
      Subkegiatan: c.subActivityName,
      Penanggung_Jawab: c.responsible,
      Ref_Renstra: c.renstraRef || '-',
      Ref_Renja: c.renjaRef || '-',
      Catatan: c.notes || '-',
    };
  });
  const wsCas = XLSX.utils.json_to_sheet(casRows);
  XLSX.utils.book_append_sheet(wb, wsCas, 'Cascading');

  // Sheet 6: Validasi
  const findings = runProjectValidation(bundle);
  const valRows = findings.map((f) => ({
    Kode_Aturan: f.ruleCode,
    Status_Otomatis: f.status,
    Status_Efektif: getEffectiveValidationStatus(f),
    Temuan: f.title,
    Uraian: f.description,
    Rekomendasi: f.recommendation,
    Catatan_Pemeriksa: f.humanReviewNote || '-',
  }));
  const wsVal = XLSX.utils.json_to_sheet(valRows);
  XLSX.utils.book_append_sheet(wb, wsVal, 'Validasi');

  XLSX.writeFile(wb, `pohon-kinerja-${safeSlug(bundle.project.name)}.xlsx`);
}
