import { Type } from '@google/genai';
import type {
  AiThinkingPreference,
  TreeGenerationAction,
} from '../src/types/models.ts';
import { resolveConfiguredModel } from './aiConfig.ts';
import {
  getGeminiClient,
  mapThinkingLevel,
  withRetry,
} from './geminiService.ts';

const TREE_GENERATOR_SYSTEM_INSTRUCTION = `Anda adalah Arsitek Kinerja Pemerintahan (AI Generator Pohon Kinerja OPD) yang menyusun Pohon Kinerja berbasis logika pencapaian hasil (outcome-output logic) dengan mengadopsi struktur 5 level & prinsip cascading (bukan produk resmi pemerintah daerah).

PRINSIP MUTLAK PENYUSUNAN POHON KINERJA:
1. Susun pohon berdasar LOGIKA PENCAPAIAN HASIL: kondisi/permasalahan -> hasil akhir (Level 1 Ultimate Outcome) -> hasil antara (Level 2 & 3 Intermediate Outcome) -> hasil langsung pemanfaatan layanan (Level 4 Immediate Outcome) -> keluaran produk/jasa/regulasi (Level 5 Output) -> prasyarat keberhasilan & kontribusi lintas bidang/unit.
2. DILARANG SEKADAR MENYALIN struktur administratif Tujuan-Sasaran-Program-Kegiatan-Subkegiatan. Program bukan otomatis sasaran; output bukan otomatis outcome!
3. Hormati KONFIGURASI 5 LEVEL proyek yang dikirim (label, kategori outcome/output, panduan penanggung jawab).
4. Bedakan tegas asal indikator pada setiap simpul:
   - "resmi_dokumen": jika indikator benar-benar tertulis dalam dokumen/ekstraksi/data resmi terpilih.
   - "rekomendasi_ai": jika Anda mengusulkan indikator baru yang belum ada di dokumen — WAJIB sertakan alasan, definisi operasional usulan, formula, dan satuan yang disarankan.
   - "belum_tersedia": jika belum ada indikator yang memadai dan tidak bisa diusulkan secara yakin.
5. DILARANG MENGARANG BASELINE ATAU TARGET! Jika baseline atau target tahunan tidak tercantum dalam input sumber, WAJIB tulis tepat: "BELUM TERSEDIA".
6. Setiap simpul WAJIB menjelaskan: whyNeeded (mengapa diperlukan), problemSolved (masalah yang diatasi), expectedResult (hasil yang diharapkan), contributionUpward (kontribusi ke simpul di atas), contributionDownward (kontribusi dari simpul di bawah), reasoning (dasar pemikiran), confidence (0-100), dan verificationChecklist (daftar hal yang perlu diverifikasi manusia).
7. Dukung ragam relasi: "hierarchical" (hierarkis), "contribution" (kontribusi), "prerequisite" (prasyarat), "crosscutting" (lintas bidang), dan "supporting" (pendukung). Tidak semua simpul harus hanya punya 1 induk; cantumkan multi-parent bila relevan secara substantif!
8. Pastikan seluruh sourceNodeId dan targetNodeId pada daftar relasi merujuk ID simpul yang valid (baik ID simpul yang baru dibuat maupun ID simpul proyek induk yang diberikan saat generate cabang).
9. Jika ada keterlibatan mitra/instansi eksternal lintas sektor yang relevan pada dokumen (mis. BULOG, BAPANAS, Kelurahan, Poktan/KWT, atau OPD lain), cantumkan ringkas di "externalCrossCuttingNotes" dalam format "NAMA MITRA : Peran/Kontribusi". Jika tidak ada pada dokumen, isi array kosong [].`;

const INDICATOR_DRAFT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    name: { type: Type.STRING },
    originStatus: { type: Type.STRING }, // resmi_dokumen | rekomendasi_ai | belum_tersedia
    recommendationReason: { type: Type.STRING },
    operationalDefinition: { type: Type.STRING },
    formula: { type: Type.STRING },
    unit: { type: Type.STRING },
    indicatorType: { type: Type.STRING }, // IKU | IKK | Indikator Output | Indikator Proses | Lainnya
    dataSource: { type: Type.STRING },
    baseline: { type: Type.STRING },
    targetsNote: { type: Type.STRING },
    sourceDocumentTitle: { type: Type.STRING },
    sourcePageOrSheet: { type: Type.STRING },
  },
  required: [
    'id',
    'name',
    'originStatus',
    'recommendationReason',
    'operationalDefinition',
    'formula',
    'unit',
    'indicatorType',
    'dataSource',
    'baseline',
    'targetsNote',
    'sourceDocumentTitle',
    'sourcePageOrSheet',
  ],
};

const NODE_DRAFT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    level: { type: Type.INTEGER },
    levelType: { type: Type.STRING },
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    responsible: { type: Type.STRING },
    whyNeeded: { type: Type.STRING },
    problemSolved: { type: Type.STRING },
    expectedResult: { type: Type.STRING },
    contributionUpward: { type: Type.STRING },
    contributionDownward: { type: Type.STRING },
    reasoning: { type: Type.STRING },
    confidence: { type: Type.NUMBER },
    verificationChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
    sourceDocumentTitle: { type: Type.STRING },
    sourcePageOrSheet: { type: Type.STRING },
    nomenclatureName: { type: Type.STRING },
    externalCrossCuttingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    indicators: { type: Type.ARRAY, items: INDICATOR_DRAFT_SCHEMA },
  },
  required: [
    'id',
    'level',
    'levelType',
    'title',
    'description',
    'responsible',
    'whyNeeded',
    'problemSolved',
    'expectedResult',
    'contributionUpward',
    'contributionDownward',
    'reasoning',
    'confidence',
    'verificationChecklist',
    'sourceDocumentTitle',
    'sourcePageOrSheet',
    'indicators',
  ],
};

const RELATION_DRAFT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    sourceNodeId: { type: Type.STRING },
    targetNodeId: { type: Type.STRING },
    relationType: { type: Type.STRING }, // hierarchical | contribution | prerequisite | crosscutting | supporting
    explanation: { type: Type.STRING },
    logicalReason: { type: Type.STRING },
    evidence: { type: Type.STRING },
    confidence: { type: Type.NUMBER },
  },
  required: [
    'id',
    'sourceNodeId',
    'targetNodeId',
    'relationType',
    'explanation',
    'logicalReason',
    'evidence',
    'confidence',
  ],
};

const TREE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    nodes: { type: Type.ARRAY, items: NODE_DRAFT_SCHEMA },
    relations: { type: Type.ARRAY, items: RELATION_DRAFT_SCHEMA },
  },
  required: ['summary', 'nodes', 'relations'],
};

const ALTERNATIVES_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    alternatives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          reasoning: { type: Type.STRING },
          outcomeFocusNote: { type: Type.STRING },
          recommendedIndicatorName: { type: Type.STRING },
          recommendedUnit: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: [
          'id',
          'title',
          'description',
          'reasoning',
          'outcomeFocusNote',
          'recommendedIndicatorName',
          'recommendedUnit',
          'confidence',
        ],
      },
    },
  },
  required: ['summary', 'alternatives'],
};

const REFINE_NODE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    refinedNode: NODE_DRAFT_SCHEMA,
  },
  required: ['summary', 'refinedNode'],
};

const RELATION_ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    relationFindings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          relationId: { type: Type.STRING },
          sourceNodeTitle: { type: Type.STRING },
          targetNodeTitle: { type: Type.STRING },
          logicStatus: { type: Type.STRING }, // kuat | perlu_perbaikan | lemah_administratif
          assessment: { type: Type.STRING },
          suggestion: { type: Type.STRING },
          suggestedRelationType: { type: Type.STRING },
        },
        required: [
          'id',
          'sourceNodeTitle',
          'targetNodeTitle',
          'logicStatus',
          'assessment',
          'suggestion',
        ],
      },
    },
  },
  required: ['summary', 'relationFindings'],
};

const ACTION_DIRECTIVES: Record<TreeGenerationAction, string> = {
  create_new_tree:
    'Rancang Pohon Kinerja BARU yang utuh (Level 1 sampai Level 5) berdasarkan input strategis, permasalahan, dokumen, dan analisis terverifikasi yang dipilih pengguna. Pastikan ada minimal 1 Ultimate Outcome (L1), Intermediate Outcome (L2-L3), Immediate Outcome (L4), dan Output (L5) dengan hubungan kontribusi & lintas bidang yang logis.',
  generate_full_tree:
    'Hasilkan struktur lengkap Pohon Kinerja 5 level untuk proyek ini dengan memperhatikan data eksisting yang dipilih serta melengkapi kekosongan logika hasil dari Level 1 hingga Level 5 beserta prasyarat dan kontribusi lintas bidang.',
  generate_branch:
    'Fokus HANYA menyusun cabang turunan (simpul anak/cucu & relasi) di bawah SIMPUL TARGET CABANG yang ditentukan. Gunakan ID simpul target cabang persis sebagai sourceNodeId relasi teratas dari cabang baru, dan gunakan ID simpul baru yang unik (mis. "gen-br-1", "gen-br-2", dst.).',
  regenerate_branch:
    'Regenerasi ULANG cabang turunan di bawah SIMPUL TARGET CABANG agar logika outcome-output lebih tajam dan tidak administratif. Jangan mengubah simpul induk atau cabang saudara lainnya; hasilkan node & relasi baru hanya di bawah simpul target.',
  generate_alternatives:
    'Buatkan 3 alternatif rumusan hasil kinerja yang lebih berorientasi outcome/dampak untuk simpul yang dipilih (hindari redaksi administratif kegiatan/anggaran), lengkap dengan alasan pemilihan dan usulan indikatornya.',
  refine_node:
    'Perbaiki rumusan, deskripsi, dasar pemikiran, penjelasan kontribusi atas-bawah, dan indikator pada simpul target agar memenuhi kaidah pohon kinerja berbasis hasil.',
  analyze_relations:
    'Audit secara mendalam seluruh hubungan kinerja pada pohon yang diberikan: evaluasi apakah setiap relasi memiliki logika kontribusi hasil yang kuat, apakah ada hubungan prasyarat/crosscutting yang terlewat, atau apakah masih terjebak urutan administratif program-kegiatan.',
};

export async function generatePerformanceTreeServer(params: {
  projectId: string;
  action: TreeGenerationAction;
  modelId?: string;
  thinkingPreference?: AiThinkingPreference;
  inputBundleJson: string;
}): Promise<{
  action: TreeGenerationAction;
  rawResult: Record<string, unknown>;
  modelId: string;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
}> {
  if (params.inputBundleJson.length > 48000) {
    throw new Error('Ukuran konteks input generator melebihi batas aman 48.000 karakter.');
  }

  const model = resolveConfiguredModel(params.modelId);
  const ai = getGeminiClient();
  const started = Date.now();
  const directive = ACTION_DIRECTIVES[params.action];

  const responseSchema =
    params.action === 'generate_alternatives'
      ? ALTERNATIVES_RESPONSE_SCHEMA
      : params.action === 'refine_node'
      ? REFINE_NODE_RESPONSE_SCHEMA
      : params.action === 'analyze_relations'
      ? RELATION_ANALYSIS_RESPONSE_SCHEMA
      : TREE_RESPONSE_SCHEMA;

  const prompt = `AKSI GENERATOR: ${params.action}
INSTRUKSI SPESIFIK: ${directive}

DATA INPUT TERPILIH PENGGUNA (Proyek, Periode, Konfigurasi 5 Level, Unit Kerja, Dokumen/Kutipan Sumber, Hasil Analisis Terverifikasi, & Target Cabang/Simpul):
${params.inputBundleJson}

INGAT:
- Baseline dan target tahunan yang tidak ada di input sumber WAJIB diisi "BELUM TERSEDIA".
- Jangan mengarang halaman atau kutipan sumber. Jika sumber tidak tercantum, isi "Tidak ditemukan dalam dokumen yang dianalisis".
- Setiap simpul harus menjelaskan whyNeeded, problemSolved, expectedResult, contributionUpward, contributionDownward, reasoning, dan verificationChecklist.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: model.id,
      contents: prompt,
      config: {
        systemInstruction: TREE_GENERATOR_SYSTEM_INSTRUCTION,
        thinkingConfig: model.supportsThinkingLevel
          ? { thinkingLevel: mapThinkingLevel(params.thinkingPreference ?? 'MEDIUM') }
          : undefined,
        responseMimeType: 'application/json',
        responseSchema,
      },
    })
  );

  const durationMs = Date.now() - started;
  const rawResult = JSON.parse(response.text ?? '{}') as Record<string, unknown>;
  const usageMeta = response.usageMetadata;

  return {
    action: params.action,
    rawResult,
    modelId: model.id,
    durationMs,
    usage: {
      inputTokens: usageMeta?.promptTokenCount ?? 0,
      outputTokens: usageMeta?.candidatesTokenCount ?? 0,
      totalTokens: usageMeta?.totalTokenCount ?? 0,
    },
  };
}
