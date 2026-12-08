import * as mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';
import {
  DocumentExtraction,
  DocumentExtractionStatus,
  ExtractedTable,
  ExtractedTableRow,
  ExtractedTextBlock,
  PlanningDocumentFormat,
} from '../types/models';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const BLOCKED_MACRO_EXTENSIONS = ['.docm', '.xlsm', '.pptm', '.dotm', '.xltm'];
const ALLOWED_EXTENSIONS: Record<string, PlanningDocumentFormat> = {
  '.pdf': 'pdf',
  '.docx': 'docx',
  '.xlsx': 'xlsx',
};

export interface ValidatedFileInfo {
  format: PlanningDocumentFormat;
  sha256Hash: string;
  arrayBuffer: ArrayBuffer;
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash if subtle crypto unavailable
  const view = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  for (let i = 0; i < Math.min(view.length, 65536); i++) {
    h1 ^= view[i];
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fallback-${(h1 >>> 0).toString(16)}-${view.length}`;
}

export async function validatePlanningFile(file: File): Promise<ValidatedFileInfo> {
  const lowerName = file.name.toLowerCase();

  if (BLOCKED_MACRO_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    throw new Error(
      'File dengan macro (.docm, .xlsm, .pptm) ditolak demi keamanan agar tidak ada script atau macro yang dijalankan.'
    );
  }

  const matchedExt = Object.keys(ALLOWED_EXTENSIONS).find((ext) =>
    lowerName.endsWith(ext)
  );
  if (!matchedExt) {
    throw new Error(
      'Format file tidak didukung. Gunakan file dokumen berformat PDF (.pdf), Word (.docx), atau Excel (.xlsx).'
    );
  }

  if (file.size === 0) {
    throw new Error('File berukuran 0 byte (kosong) dan tidak dapat diproses.');
  }

  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    throw new Error(
      `Ukuran file melebihi batas maksimal 25 MB (ukuran file: ${(
        file.size /
        (1024 * 1024)
      ).toFixed(2)} MB).`
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const format = ALLOWED_EXTENSIONS[matchedExt];

  // Magic-byte verification to catch corrupted/renamed files
  if (format === 'pdf') {
    const header = String.fromCharCode(...bytes.slice(0, 5));
    if (!header.startsWith('%PDF-')) {
      throw new Error(
        'Berkas .pdf tampak rusak atau bukan dokumen PDF yang valid (header %PDF tidak ditemukan).'
      );
    }
  } else {
    // DOCX and XLSX are OpenXML ZIP containers starting with PK\x03\x04 or PK\x05\x06
    const isZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      (bytes[2] === 0x03 || bytes[2] === 0x05);
    if (!isZip) {
      throw new Error(
        `Berkas .${format} tampak rusak atau bukan dokumen OpenXML (.${format}) yang valid.`
      );
    }
  }

  const sha256Hash = await computeSha256Hex(arrayBuffer);
  return { format, sha256Hash, arrayBuffer };
}

function indexToColumnLetter(colIdx: number): string {
  return XLSX.utils.encode_col(colIdx);
}

function detectHeadingText(line: string, fontHeight: number, medianHeight: number): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 140) return false;
  if (/^(BAB\s+[IVXLC0-9]+|BAGIAN\s+|PASAL\s+)/i.test(trimmed)) return true;
  if (/^\d+(\.\d+){0,3}\s+[A-Z]/.test(trimmed) && trimmed.length < 95) return true;
  if (fontHeight > medianHeight * 1.18 && trimmed.length < 100) return true;
  return false;
}

export interface DocumentParseOutcome {
  status: DocumentExtractionStatus;
  extraction: DocumentExtraction;
  warningMessage?: string;
}

export async function parsePlanningDocument(params: {
  documentId: string;
  projectId: string;
  format: PlanningDocumentFormat;
  arrayBuffer: ArrayBuffer;
}): Promise<DocumentParseOutcome> {
  const { documentId, projectId, format, arrayBuffer } = params;
  if (format === 'pdf') {
    return parsePdfDocument(documentId, projectId, arrayBuffer);
  }
  if (format === 'docx') {
    return parseDocxDocument(documentId, projectId, arrayBuffer);
  }
  return parseXlsxDocument(documentId, projectId, arrayBuffer);
}

async function parsePdfDocument(
  documentId: string,
  projectId: string,
  arrayBuffer: ArrayBuffer
): Promise<DocumentParseOutcome> {
  // Clone bytes because pdfjs transfers buffer to worker
  const bufferCopy = arrayBuffer.slice(0);
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bufferCopy),
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  if (numPages === 0) {
    throw new Error('Dokumen PDF tidak memiliki halaman.');
  }

  const blocks: ExtractedTextBlock[] = [];
  const tables: ExtractedTable[] = [];
  const pageNames: string[] = [];
  let totalChars = 0;

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const pageLabel = `Halaman ${pageNum}`;
    pageNames.push(pageLabel);
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();

    interface PositionedItem {
      str: string;
      x: number;
      y: number;
      h: number;
    }

    const items: PositionedItem[] = [];
    for (const rawItem of textContent.items) {
      if ('str' in rawItem && typeof rawItem.str === 'string') {
        const cleaned = rawItem.str.replace(/\s+/g, ' ').trim();
        if (!cleaned) continue;
        const transform = rawItem.transform ?? [1, 0, 0, 12, 0, 0];
        items.push({
          str: cleaned,
          x: Number(transform[4] ?? 0),
          y: Number(transform[5] ?? 0),
          h: Math.abs(Number(transform[3] ?? 10)),
        });
      }
    }

    if (items.length === 0) continue;

    // Median font height for heading detection
    const sortedHeights = [...items].map((i) => i.h).sort((a, b) => a - b);
    const medianHeight = sortedHeights[Math.floor(sortedHeights.length / 2)] || 10;

    // Group items into visual lines by Y coordinate (top-to-bottom descending Y)
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: PositionedItem[][] = [];
    for (const item of items) {
      const lastLine = lines[lines.length - 1];
      if (!lastLine || Math.abs(lastLine[0].y - item.y) > 3.5) {
        lines.push([item]);
      } else {
        lastLine.push(item);
      }
    }

    // Sort items within each line left-to-right and cluster columns
    const lineRecords = lines.map((lineItems) => {
      const ordered = [...lineItems].sort((a, b) => a.x - b.x);
      const segments: string[] = [];
      let currentSeg = ordered[0].str;
      for (let i = 1; i < ordered.length; i++) {
        const prev = ordered[i - 1];
        const curr = ordered[i];
        // Large horizontal gap indicates likely column separation
        if (curr.x - prev.x > 55) {
          segments.push(currentSeg.trim());
          currentSeg = curr.str;
        } else {
          currentSeg += ` ${curr.str}`;
        }
      }
      segments.push(currentSeg.trim());
      const fullLineText = segments.join(' ').trim();
      const maxH = Math.max(...ordered.map((o) => o.h));
      return {
        segments,
        fullLineText,
        maxH,
      };
    });

    // Extract contiguous multi-column segments as candidate tables (>=2 columns for >=2 rows)
    let tableIdx = 0;
    let currentTableLines: string[][] = [];
    let paragraphLines: string[] = [];

    const flushParagraph = () => {
      if (paragraphLines.length === 0) return;
      const joined = paragraphLines.join(' ').replace(/\s+/g, ' ').trim();
      if (joined) {
        totalChars += joined.replace(/\s/g, '').length;
        blocks.push({
          id: `blk-${pageNum}-${blocks.length + 1}`,
          pageOrSection: pageLabel,
          pageNumber: pageNum,
          blockType: 'paragraph',
          text: joined,
        });
      }
      paragraphLines = [];
    };

    const flushTable = () => {
      if (currentTableLines.length >= 2) {
        tableIdx += 1;
        const maxCols = Math.max(...currentTableLines.map((r) => r.length));
        const colLetters = Array.from({ length: maxCols }, (_, idx) =>
          indexToColumnLetter(idx)
        );
        const headers = currentTableLines[0].map((v, i) => v || `Kolom ${colLetters[i]}`);
        const rows: ExtractedTableRow[] = currentTableLines.map((rowVals, rIdx) => ({
          rowNumber: rIdx + 1,
          cells: colLetters.map((letter, cIdx) => ({
            colIndex: cIdx,
            columnLetter: letter,
            value: rowVals[cIdx] ?? '',
          })),
        }));
        tables.push({
          id: `tbl-pdf-${pageNum}-${tableIdx}`,
          title: `Tabel Terdeteksi (${pageLabel} · #${tableIdx})`,
          pageOrSheet: pageLabel,
          pageNumber: pageNum,
          headers,
          columnLetters: colLetters,
          rows,
        });
      } else {
        for (const segs of currentTableLines) {
          paragraphLines.push(segs.join(' '));
        }
      }
      currentTableLines = [];
    };

    for (const rec of lineRecords) {
      if (rec.segments.length >= 2) {
        flushParagraph();
        currentTableLines.push(rec.segments);
        totalChars += rec.fullLineText.replace(/\s/g, '').length;
      } else {
        flushTable();
        if (detectHeadingText(rec.fullLineText, rec.maxH, medianHeight)) {
          flushParagraph();
          totalChars += rec.fullLineText.replace(/\s/g, '').length;
          blocks.push({
            id: `blk-${pageNum}-${blocks.length + 1}`,
            pageOrSection: pageLabel,
            pageNumber: pageNum,
            blockType: 'heading',
            headingLevel: 2,
            text: rec.fullLineText,
          });
        } else {
          paragraphLines.push(rec.fullLineText);
        }
      }
    }
    flushTable();
    flushParagraph();
  }

  await loadingTask.destroy();

  const avgCharsPerPage = totalChars / Math.max(numPages, 1);
  const isScannedPdfSuspected = totalChars < 30 || avgCharsPerPage < 20;

  const extraction: DocumentExtraction = {
    documentId,
    projectId,
    parserEngine: 'pdfjs',
    pageOrSheetCount: numPages,
    sheetOrPageNames: pageNames,
    isScannedPdfSuspected,
    hasMacrosOrScriptsWarning: false,
    totalCharacterCount: totalChars,
    blocks,
    tables,
    extractedAt: new Date().toISOString(),
  };

  if (isScannedPdfSuspected) {
    return {
      status: 'perlu_ocr',
      extraction,
      warningMessage:
        'PDF terdeteksi sebagai hasil scan/gambar (lapisan teks sangat minim atau kosong). Diperlukan OCR sebelum isi dokumen dapat dianggap terbaca.',
    };
  }

  return {
    status: 'berhasil',
    extraction,
  };
}

async function parseDocxDocument(
  documentId: string,
  projectId: string,
  arrayBuffer: ArrayBuffer
): Promise<DocumentParseOutcome> {
  const result = await mammoth.convertToHtml({ arrayBuffer: arrayBuffer.slice(0) });
  // Parse HTML safely into an inert DOM document (never injected via innerHTML into live UI)
  const doc = new DOMParser().parseFromString(result.value, 'text/html');

  const blocks: ExtractedTextBlock[] = [];
  const tables: ExtractedTable[] = [];
  let totalChars = 0;
  let sectionCounter = 1;
  let currentSectionLabel = 'Bagian 1';

  const elements = Array.from(doc.body.children);
  for (const el of elements) {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      currentSectionLabel = `Bagian ${sectionCounter}: ${text.slice(0, 40)}`;
      sectionCounter += 1;
      totalChars += text.replace(/\s/g, '').length;
      blocks.push({
        id: `blk-docx-${blocks.length + 1}`,
        pageOrSection: currentSectionLabel,
        blockType: 'heading',
        headingLevel: Number(tag.slice(1)),
        text,
      });
    } else if (tag === 'p' || tag === 'ul' || tag === 'ol') {
      if (tag === 'ul' || tag === 'ol') {
        const listItems = Array.from(el.querySelectorAll('li'));
        for (const li of listItems) {
          const liText = (li.textContent ?? '').replace(/\s+/g, ' ').trim();
          if (!liText) continue;
          totalChars += liText.replace(/\s/g, '').length;
          blocks.push({
            id: `blk-docx-${blocks.length + 1}`,
            pageOrSection: currentSectionLabel,
            blockType: 'paragraph',
            text: `• ${liText}`,
          });
        }
      } else {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        totalChars += text.replace(/\s/g, '').length;
        blocks.push({
          id: `blk-docx-${blocks.length + 1}`,
          pageOrSection: currentSectionLabel,
          blockType: 'paragraph',
          text,
        });
      }
    } else if (tag === 'table') {
      const trs = Array.from(el.querySelectorAll('tr'));
      if (trs.length === 0) continue;
      const matrix = trs.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
        )
      );
      const maxCols = Math.max(...matrix.map((r) => r.length), 1);
      const colLetters = Array.from({ length: maxCols }, (_, idx) =>
        indexToColumnLetter(idx)
      );
      const headers = (matrix[0] ?? []).map((v, i) => v || `Kolom ${colLetters[i]}`);
      const rows: ExtractedTableRow[] = matrix.map((rowVals, rIdx) => {
        const rowTextLen = rowVals.join('').replace(/\s/g, '').length;
        totalChars += rowTextLen;
        return {
          rowNumber: rIdx + 1,
          cells: colLetters.map((letter, cIdx) => ({
            colIndex: cIdx,
            columnLetter: letter,
            value: rowVals[cIdx] ?? '',
          })),
        };
      });

      tables.push({
        id: `tbl-docx-${tables.length + 1}`,
        title: `Tabel DOCX #${tables.length + 1} (${currentSectionLabel})`,
        pageOrSheet: currentSectionLabel,
        headers,
        columnLetters: colLetters,
        rows,
      });
    }
  }

  const sectionNames = Array.from(
    new Set(blocks.map((b) => b.pageOrSection).concat(tables.map((t) => t.pageOrSheet)))
  );

  const extraction: DocumentExtraction = {
    documentId,
    projectId,
    parserEngine: 'mammoth',
    pageOrSheetCount: Math.max(sectionNames.length, 1),
    sheetOrPageNames: sectionNames.length > 0 ? sectionNames : ['Dokumen Utama'],
    isScannedPdfSuspected: false,
    hasMacrosOrScriptsWarning: false,
    totalCharacterCount: totalChars,
    blocks,
    tables,
    extractedAt: new Date().toISOString(),
  };

  if (totalChars === 0 && tables.length === 0) {
    return {
      status: 'gagal',
      extraction,
      warningMessage: 'Dokumen DOCX kosong atau tidak memiliki teks/tabel yang terbaca.',
    };
  }

  return {
    status: 'berhasil',
    extraction,
  };
}

async function parseXlsxDocument(
  documentId: string,
  projectId: string,
  arrayBuffer: ArrayBuffer
): Promise<DocumentParseOutcome> {
  // Parse safely without executing formulas, HTML, or VBA macros
  const workbook = XLSX.read(arrayBuffer.slice(0), {
    type: 'array',
    cellFormula: false,
    cellHTML: false,
    bookVBA: false,
  });

  const sheetNames = workbook.SheetNames ?? [];
  if (sheetNames.length === 0) {
    throw new Error('File Excel tidak memiliki sheet yang dapat dibaca.');
  }

  const blocks: ExtractedTextBlock[] = [];
  const tables: ExtractedTable[] = [];
  let totalChars = 0;

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    // header:1 without blankrows:false preserves true 1-based Excel row indices!
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });

    // Trim trailing completely empty rows while keeping row numbers intact
    let lastNonEmptyRow = -1;
    let maxCols = 0;
    for (let r = 0; r < rawMatrix.length; r++) {
      const row = rawMatrix[r] ?? [];
      const hasVal = row.some((c) => String(c ?? '').trim() !== '');
      if (hasVal) {
        lastNonEmptyRow = r;
        maxCols = Math.max(maxCols, row.length);
      }
    }

    if (lastNonEmptyRow < 0 || maxCols === 0) {
      blocks.push({
        id: `blk-xlsx-empty-${blocks.length + 1}`,
        pageOrSection: `Sheet: ${sheetName}`,
        blockType: 'heading',
        headingLevel: 2,
        text: `Sheet "${sheetName}" (Kosong)`,
      });
      continue;
    }

    const colLetters = Array.from({ length: maxCols }, (_, idx) =>
      indexToColumnLetter(idx)
    );

    // Find first non-empty row as header label candidate
    let headerRowIdx = 0;
    for (let r = 0; r <= lastNonEmptyRow; r++) {
      const row = rawMatrix[r] ?? [];
      if (row.some((c) => String(c ?? '').trim() !== '')) {
        headerRowIdx = r;
        break;
      }
    }

    const headers = colLetters.map((letter, cIdx) => {
      const val = String((rawMatrix[headerRowIdx] ?? [])[cIdx] ?? '').trim();
      return val || `Kolom ${letter}`;
    });

    const rows: ExtractedTableRow[] = [];
    for (let r = 0; r <= lastNonEmptyRow; r++) {
      const rawRow = rawMatrix[r] ?? [];
      const hasVal = rawRow.some((c) => String(c ?? '').trim() !== '');
      if (!hasVal) continue;

      const cells = colLetters.map((letter, cIdx) => {
        const value = String(rawRow[cIdx] ?? '').trim();
        totalChars += value.replace(/\s/g, '').length;
        return {
          colIndex: cIdx,
          columnLetter: letter,
          value,
        };
      });

      rows.push({
        rowNumber: r + 1, // 1-based Excel row index
        cells,
      });
    }

    blocks.push({
      id: `blk-xlsx-${blocks.length + 1}`,
      pageOrSection: `Sheet: ${sheetName}`,
      blockType: 'heading',
      headingLevel: 2,
      text: `Sheet "${sheetName}" (${rows.length} baris berisi data, ${maxCols} kolom)`,
    });

    tables.push({
      id: `tbl-xlsx-${tables.length + 1}`,
      title: `Sheet "${sheetName}"`,
      pageOrSheet: `Sheet: ${sheetName}`,
      sheetName,
      headers,
      columnLetters: colLetters,
      rows,
    });
  }

  const extraction: DocumentExtraction = {
    documentId,
    projectId,
    parserEngine: 'sheetjs',
    pageOrSheetCount: sheetNames.length,
    sheetOrPageNames: sheetNames,
    isScannedPdfSuspected: false,
    hasMacrosOrScriptsWarning: false,
    totalCharacterCount: totalChars,
    blocks,
    tables,
    extractedAt: new Date().toISOString(),
  };

  if (totalChars === 0) {
    return {
      status: 'gagal',
      extraction,
      warningMessage: 'Workbook Excel tidak memuat sel berisi data teks/angka.',
    };
  }

  return {
    status: 'berhasil',
    extraction,
  };
}

export async function renderPdfPageToCanvas(
  data: ArrayBuffer,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.25
): Promise<void> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(data.slice(0)),
  });
  const pdfDoc = await loadingTask.promise;
  try {
    const safePage = Math.max(1, Math.min(pageNumber, pdfDoc.numPages));
    const page = await pdfDoc.getPage(safePage);
    const viewport = page.getViewport({ scale });
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    }).promise;
  } finally {
    await loadingTask.destroy();
  }
}
