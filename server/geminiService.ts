import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AiAnalysisType,
  AiThinkingPreference,
} from '../src/types/models.ts';
import { AI_LIMITS, resolveConfiguredModel } from './aiConfig.ts';

export class AiServiceError extends Error {
  statusCode: number;
  errorCode: string;
  userMessage: string;
  retryable: boolean;

  constructor(params: {
    statusCode: number;
    errorCode: string;
    userMessage: string;
    retryable: boolean;
    rawMessage?: string;
  }) {
    super(params.rawMessage ?? params.userMessage);
    this.statusCode = params.statusCode;
    this.errorCode = params.errorCode;
    this.userMessage = params.userMessage;
    this.retryable = params.retryable;
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedKeyFlag = '';

export function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiServiceError({
      statusCode: 503,
      errorCode: 'API_KEY_MISSING',
      userMessage:
        'Kunci Gemini API belum diatur di server. Silakan tambahkan GEMINI_API_KEY pada panel Settings > Secrets.',
      retryable: false,
    });
  }
  if (!cachedClient || cachedKeyFlag !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKeyFlag = apiKey;
  }
  return cachedClient;
}

export function mapThinkingLevel(pref?: AiThinkingPreference): ThinkingLevel {
  if (pref === 'LOW') return ThinkingLevel.LOW;
  if (pref === 'HIGH') return ThinkingLevel.HIGH;
  return ThinkingLevel.MEDIUM;
}

function redactSecrets(text: string): string {
  return text
    .replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/key=[^&\s]+/gi, 'key=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
}

export function sanitizeAndTranslateError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;
  const errObj = err as { status?: unknown; code?: unknown; message?: unknown } | null;
  const numericStatus = Number(errObj?.status ?? 0);
  const raw = redactSecrets(err instanceof Error ? err.message : String(err));
  const upper = raw.toUpperCase();

  if (
    numericStatus === 429 ||
    upper.includes('429') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('QUOTA')
  ) {
    return new AiServiceError({
      statusCode: 429,
      errorCode: 'RESOURCE_EXHAUSTED',
      userMessage:
        'Kuota atau batas permintaan Gemini API tercapai (429). Coba beralih ke model Gemini 3.1 Flash Lite, perkecil ukuran/jumlah chunk, atau tunggu beberapa saat.',
      retryable: true,
      rawMessage: raw,
    });
  }
  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    ((numericStatus === 400 || upper.includes('400')) && upper.includes('API KEY'))
  ) {
    return new AiServiceError({
      statusCode: 400,
      errorCode: 'API_KEY_INVALID',
      userMessage:
        'Kunci Gemini API tidak valid (400). Periksa kembali konfigurasi di panel Settings > Secrets.',
      retryable: false,
      rawMessage: raw,
    });
  }
  if (
    numericStatus === 403 ||
    upper.includes('403') ||
    upper.includes('PERMISSION_DENIED')
  ) {
    return new AiServiceError({
      statusCode: 403,
      errorCode: 'PERMISSION_DENIED',
      userMessage:
        'Akses Gemini API ditolak (403). Periksa izin kunci API Anda di panel Settings > Secrets.',
      retryable: false,
      rawMessage: raw,
    });
  }
  if (
    numericStatus === 404 ||
    upper.includes('404') ||
    upper.includes('NOT_FOUND')
  ) {
    return new AiServiceError({
      statusCode: 404,
      errorCode: 'MODEL_NOT_FOUND',
      userMessage:
        'Model AI yang dipilih tidak ditemukan atau tidak didukung (404). Pilih model aktif dari konfigurasi backend di Pengaturan AI.',
      retryable: false,
      rawMessage: raw,
    });
  }
  if (
    numericStatus === 400 ||
    upper.includes('400') ||
    upper.includes('INVALID_ARGUMENT')
  ) {
    return new AiServiceError({
      statusCode: 400,
      errorCode: 'INVALID_ARGUMENT',
      userMessage:
        'Permintaan ditolak karena parameter atau ukuran potongan data tidak sesuai. Kurangi cakupan input dan coba lagi.',
      retryable: false,
      rawMessage: raw,
    });
  }

  if (
    numericStatus === 503 ||
    upper.includes('503') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND')
  ) {
    return new AiServiceError({
      statusCode: 503,
      errorCode: 'SERVICE_UNAVAILABLE',
      userMessage:
        'Model Gemini API sedang mengalami lonjakan trafik sementara (503). Silakan coba beberapa saat lagi atau pilih model alternatif di Pengaturan AI.',
      retryable: true,
      rawMessage: raw,
    });
  }

  return new AiServiceError({
    statusCode: 502,
    errorCode: 'UPSTREAM_AI_ERROR',
    userMessage:
      'Terjadi kendala saat menghubungi layanan Gemini API. Periksa koneksi server dan coba ulangi beberapa saat lagi.',
    retryable: true,
    rawMessage: raw,
  });
}

export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const mapped = sanitizeAndTranslateError(err);
      // Do not retry auth/invalid argument/404 errors
      if (!mapped.retryable || attempt === 2) {
        throw mapped;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw sanitizeAndTranslateError(lastErr);
}

const CITATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    documentId: { type: Type.STRING },
    documentName: { type: Type.STRING },
    category: { type: Type.STRING },
    pageOrSheet: { type: Type.STRING },
    rowNumber: { type: Type.INTEGER },
    columnLetter: { type: Type.STRING },
    quote: { type: Type.STRING },
    isMissingEvidence: { type: Type.BOOLEAN },
  },
  required: ['documentId', 'documentName', 'category', 'pageOrSheet', 'quote', 'isMissingEvidence'],
};

const CHUNK_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    facts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          elementType: { type: Type.STRING },
          label: { type: Type.STRING },
          statement: { type: Type.STRING },
          citation: CITATION_SCHEMA,
        },
        required: ['elementType', 'label', 'statement', 'citation'],
      },
    },
    observations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          epistemicType: { type: Type.STRING },
          detail: { type: Type.STRING },
          reason: { type: Type.STRING },
          citation: CITATION_SCHEMA,
        },
        required: ['topic', 'epistemicType', 'detail', 'reason', 'citation'],
      },
    },
    missingTopicsInChunk: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['facts', 'observations', 'missingTopicsInChunk'],
};

const SYNTHESIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    executiveSummary: { type: Type.STRING },
    facts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          elementType: { type: Type.STRING },
          label: { type: Type.STRING },
          statement: { type: Type.STRING },
          citation: CITATION_SCHEMA,
        },
        required: ['elementType', 'label', 'statement', 'citation'],
      },
    },
    interpretations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          statement: { type: Type.STRING },
          basisNote: { type: Type.STRING },
        },
        required: ['topic', 'statement', 'basisNote'],
      },
    },
    missingInformation: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          expectedScope: { type: Type.STRING },
          statusNote: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ['topic', 'expectedScope', 'statusNote', 'reason'],
      },
    },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          severity: { type: Type.STRING },
          title: { type: Type.STRING },
          epistemicType: { type: Type.STRING },
          factSummary: { type: Type.STRING },
          interpretationSummary: { type: Type.STRING },
          reason: { type: Type.STRING },
          relatedNodeId: { type: Type.STRING },
          relatedIndicatorId: { type: Type.STRING },
          citation: CITATION_SCHEMA,
        },
        required: [
          'category',
          'severity',
          'title',
          'epistemicType',
          'factSummary',
          'interpretationSummary',
          'reason',
          'citation',
        ],
      },
    },
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          temuan: { type: Type.STRING },
          kondisi: { type: Type.STRING },
          analisis: { type: Type.STRING },
          dasarPertimbangan: { type: Type.STRING },
          rekomendasi: { type: Type.STRING },
          dampak: { type: Type.STRING },
          prioritas: { type: Type.STRING },
          referensiDokumen: { type: Type.STRING },
          kutipanBukti: { type: Type.STRING },
          suggestedTargetType: { type: Type.STRING },
          suggestedTargetId: { type: Type.STRING },
          suggestedField: { type: Type.STRING },
          suggestedValue: { type: Type.STRING },
          citation: CITATION_SCHEMA,
        },
        required: [
          'temuan',
          'kondisi',
          'analisis',
          'dasarPertimbangan',
          'rekomendasi',
          'dampak',
          'prioritas',
          'referensiDokumen',
          'kutipanBukti',
          'citation',
        ],
      },
    },
    confidence: {
      type: Type.OBJECT,
      properties: {
        level: { type: Type.STRING },
        score: { type: Type.NUMBER },
        rationale: { type: Type.STRING },
      },
      required: ['level', 'score', 'rationale'],
    },
  },
  required: [
    'executiveSummary',
    'facts',
    'interpretations',
    'missingInformation',
    'findings',
    'recommendations',
    'confidence',
  ],
};

const ANALYSIS_TYPE_DIRECTIVES: Record<AiAnalysisType, string> = {
  analisis_dokumen:
    'Analisis menyeluruh terhadap dokumen terpilih: identifikasi isu strategis, kondisi/permasalahan, tugas dan fungsi, tujuan, sasaran, indikator, definisi operasional, formula, satuan, baseline, target, program, kegiatan, subkegiatan, serta penanggung jawab. Pisahkan tegas fakta eksplisit dan interpretasi.',
  ekstraksi_kinerja:
    'Ekstrak butir kinerja terstruktur (isu_strategis, kondisi_permasalahan, tugas_dan_fungsi, tujuan, sasaran, indikator, definisi_operasional, formula, satuan, baseline, target, program, kegiatan, subkegiatan, penanggung_jawab) lengkap dengan kutipan verbatim dan lokasi halaman/sheet/baris/kolom.',
  analisis_keterkaitan:
    'Evaluasi logika keterkaitan kinerja (bukan sekadar urutan administratif tujuan-program-kegiatan): uji hubungan logis tujuan-sasaran, kesesuaian indikator terhadap sasaran, kontribusi outcome-output antarlevel (Level 1-5), prasyarat keberhasilan, hubungan lintas bidang (crosscutting), serta deteksi sasaran yang belum memiliki dukungan hasil di bawahnya.',
  analisis_konsistensi:
    'Bandingkan lintas dokumen (Renstra, Renja, IKU, Perjanjian Kinerja, LKIP, dan dokumen pendukung) serta data proyek. Deteksi perbedaan nama indikator, definisi operasional, formula, satuan, baseline, target tahunan, periode, sasaran, dan data yang tidak ditemukan. Telaah substansi dan konteks indikator (jangan menyimpulkan dua indikator berbeda semata karena perbedaan redaksi nama).',
  analisis_kesenjangan:
    'Identifikasi kesenjangan kelengkapan kinerja dan dokumen: indikator tanpa definisi/formula/satuan, target atau sumber data belum tersedia, sasaran tanpa hubungan kontribusi, kegiatan/subkegiatan yang kontribusinya belum jelas, dan kategori dokumen perencanaan yang belum diunggah. Berikan alasan jelas untuk setiap temuan.',
  rekomendasi_ai:
    'Rumuskan rekomendasi perbaikan yang operasional dan dapat ditinjau oleh perencana OPD: setiap rekomendasi wajib berisi temuan, kondisi, analisis, dasar pertimbangan, rekomendasi konkret, dampak, prioritas (tinggi/sedang/rendah), referensi dokumen, dan kutipan bukti. Jangan mengasumsikan perubahan otomatis berlaku tanpa persetujuan pengguna.',
};

const STRICT_SYSTEM_INSTRUCTION = `Anda adalah AI Analysis Engine untuk aplikasi penyusunan Pohon Kinerja Perangkat Daerah (OPD) di Indonesia yang mengadopsi arsitektur 5 level kinerja & cascading berbasis outcome-output.
ATURAN EPISTEMIK MUTLAK (TIDAK BOLEH DILANGGAR):
1. Anda HANYA boleh menggunakan isi chunk dokumen terpilih, hasil ekstraksi Tahap 2, dan konteks data proyek yang dikirimkan kepada Anda.
2. DILARANG KERAS mengarang nama dokumen, halaman, sheet, nomor baris, huruf kolom, angka target, baseline, formula, atau kutipan.
3. Jika suatu informasi tidak tercantum dalam teks sumber yang diberikan, Anda WAJIB menulis tepat: "Tidak ditemukan dalam dokumen yang dianalisis" pada kutipan/status terkait dan memasukkannya ke bagian missingInformation/isMissingEvidence=true.
4. Selalu bedakan secara tegas:
   - FAKTA EKSPLISIT: pernyataan langsung yang ada di dokumen sumber dengan kutipan persis.
   - INTERPRETASI: penalaran analitis atau sintesis atas hubungan antar fakta.
   - TIDAK DITEMUKAN: informasi yang seharusnya ada menurut kaidah SAKIP/Pohon Kinerja tetapi absen dari dokumen.
5. Gunakan Bahasa Indonesia formal pemerintahan yang jelas, objektif, dan ringkas.`;

export async function testGeminiConnection(requestedModelId?: string): Promise<{
  ok: boolean;
  modelId: string;
  latencyMs: number;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
}> {
  const model = resolveConfiguredModel(requestedModelId);
  const ai = getGeminiClient();
  const started = Date.now();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: model.id,
      contents: 'Balas dengan objek JSON status siap berbahasa Indonesia untuk tes koneksi.',
      config: {
        thinkingConfig: model.supportsThinkingLevel
          ? { thinkingLevel: ThinkingLevel.LOW }
          : undefined,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING },
            message: { type: Type.STRING },
          },
          required: ['status', 'message'],
        },
      },
    })
  );

  const latencyMs = Date.now() - started;
  const parsed = JSON.parse(response.text ?? '{}') as { status?: string };
  const usageMeta = response.usageMetadata;

  return {
    ok: Boolean(parsed),
    modelId: model.id,
    latencyMs,
    usage: {
      inputTokens: usageMeta?.promptTokenCount ?? 0,
      outputTokens: usageMeta?.candidatesTokenCount ?? 0,
      totalTokens: usageMeta?.totalTokenCount ?? 0,
    },
  };
}

export async function analyzeDocumentChunkServer(params: {
  projectId: string;
  analysisType: AiAnalysisType;
  modelId?: string;
  thinkingPreference?: AiThinkingPreference;
  chunkIndex: number;
  totalChunks: number;
  chunkText: string;
  chunkMeta: {
    documentId: string;
    documentName: string;
    category: string;
    pageOrSheetRange: string;
  };
  projectContextSummary: string;
}): Promise<{
  chunkResult: {
    facts: Array<Record<string, unknown>>;
    observations: Array<Record<string, unknown>>;
    missingTopicsInChunk: string[];
  };
  modelId: string;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
}> {
  if (params.chunkText.length > AI_LIMITS.maxSinglePayloadChars) {
    throw new AiServiceError({
      statusCode: 400,
      errorCode: 'CHUNK_TOO_LARGE',
      userMessage: `Ukuran potongan teks melebihi batas aman (${AI_LIMITS.maxSinglePayloadChars} karakter). Perkecil ukuran chunk pada Pengaturan AI.`,
      retryable: false,
    });
  }

  const model = resolveConfiguredModel(params.modelId);
  const ai = getGeminiClient();
  const started = Date.now();
  const directive = ANALYSIS_TYPE_DIRECTIVES[params.analysisType];

  const prompt = `JENIS ANALISIS: ${params.analysisType}
ARAHAN: ${directive}

CHUNK ${params.chunkIndex + 1} DARI ${params.totalChunks}
DOKUMEN: ${params.chunkMeta.documentName} | KATEGORI: ${params.chunkMeta.category} | LOKASI: ${params.chunkMeta.pageOrSheetRange} | ID: ${params.chunkMeta.documentId}

RINGKASAN KONTEKS PROYEK TERKAIT:
${params.projectContextSummary}

TEKS CHUNK SUMBER (setiap baris memuat penanda lokasi sumber):
"""
${params.chunkText}
"""

Instruksi:
- Ekstrak semua FAKTA EKSPLISIT kinerja pada chunk ini (elementType wajib salah satu dari: isu_strategis, kondisi_permasalahan, tugas_dan_fungsi, tujuan, sasaran, indikator, definisi_operasional, formula, satuan, baseline, target, program, kegiatan, subkegiatan, penanggung_jawab).
- Cantumkan citation dengan documentId="${params.chunkMeta.documentId}", documentName="${params.chunkMeta.documentName}", category="${params.chunkMeta.category}", pageOrSheet yang akurat dari penanda baris, rowNumber/columnLetter bila ada, dan quote verbatim singkat.
- Catat observasi awal keterkaitan/konsistensi/kesenjangan bila terlihat, tandai epistemicType="fakta" atau "interpretasi" atau "kesenjangan".
- Jika topik penting tidak muncul dalam chunk ini, catat di missingTopicsInChunk tanpa mengarang.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: model.id,
      contents: prompt,
      config: {
        systemInstruction: STRICT_SYSTEM_INSTRUCTION,
        thinkingConfig: model.supportsThinkingLevel
          ? { thinkingLevel: mapThinkingLevel(params.thinkingPreference ?? 'LOW') }
          : undefined,
        responseMimeType: 'application/json',
        responseSchema: CHUNK_RESPONSE_SCHEMA,
      },
    })
  );

  const durationMs = Date.now() - started;
  const parsed = JSON.parse(response.text ?? '{"facts":[],"observations":[],"missingTopicsInChunk":[]}') as {
    facts?: Array<Record<string, unknown>>;
    observations?: Array<Record<string, unknown>>;
    missingTopicsInChunk?: string[];
  };
  const usageMeta = response.usageMetadata;

  return {
    chunkResult: {
      facts: Array.isArray(parsed.facts) ? parsed.facts : [],
      observations: Array.isArray(parsed.observations) ? parsed.observations : [],
      missingTopicsInChunk: Array.isArray(parsed.missingTopicsInChunk)
        ? parsed.missingTopicsInChunk
        : [],
    },
    modelId: model.id,
    durationMs,
    usage: {
      inputTokens: usageMeta?.promptTokenCount ?? 0,
      outputTokens: usageMeta?.candidatesTokenCount ?? 0,
      totalTokens: usageMeta?.totalTokenCount ?? 0,
    },
  };
}

export async function synthesizeAnalysisServer(params: {
  projectId: string;
  analysisType: AiAnalysisType;
  modelId?: string;
  thinkingPreference?: AiThinkingPreference;
  sourceDocuments: Array<{
    documentId: string;
    documentName: string;
    category: string;
    pageOrSheetCount: number;
    planningYear: string;
  }>;
  aggregatedChunkFacts: Array<Record<string, unknown>>;
  aggregatedObservations: Array<Record<string, unknown>>;
  stage2VerifiedItems: Array<Record<string, unknown>>;
  projectSnapshotJson: string;
  missingDocumentCategories: string[];
}): Promise<{
  synthesized: Record<string, unknown>;
  modelId: string;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
}> {
  const model = resolveConfiguredModel(params.modelId);
  const ai = getGeminiClient();
  const started = Date.now();
  const directive = ANALYSIS_TYPE_DIRECTIVES[params.analysisType];

  const prompt = `SINTESIS AKHIR ANALISIS AI
JENIS ANALISIS: ${params.analysisType}
ARAHAN KHUSUS: ${directive}

DOKUMEN YANG DIPILIH PENGGUNA:
${JSON.stringify(params.sourceDocuments, null, 2)}

KATEGORI DOKUMEN YANG BELUM TERUNGGAH DI PROYEK:
${JSON.stringify(params.missingDocumentCategories)}

FAKTA EKSPLISIT HASIL PEMBACAAN BERTAHAP CHUNK:
${JSON.stringify(params.aggregatedChunkFacts.slice(0, 80))}

OBSERVASI AWAL CHUNK:
${JSON.stringify(params.aggregatedObservations.slice(0, 60))}

INFORMASI TERIDENTIFIKASI TAHAP 2 (VERIFIKASI MANUAL PENGGUNA):
${JSON.stringify(params.stage2VerifiedItems.slice(0, 60))}

DATA POHON KINERJA, INDIKATOR, TARGET & CASCADING PROYEK SAAT INI:
${params.projectSnapshotJson.slice(0, 14000)}

TUGAS SINTESIS JSON:
1. Susun executiveSummary singkat & objektif berbasis bukti yang benar-benar ada.
2. Pisahkan secara tegas:
   - facts: fakta eksplisit dengan citation lengkap (documentId, documentName, category, pageOrSheet, rowNumber, columnLetter, quote).
   - interpretations: analisis/penalaran hubungan logis, konsistensi substansi (bukan sekadar kesamaan nama), atau kesenjangan kinerja.
   - missingInformation: hal yang dicari tetapi absen — statusNote wajib berisi "Tidak ditemukan dalam dokumen yang dianalisis".
3. Susun findings terklasifikasi severity ("kritis" | "sedang" | "informasi") & epistemicType ("fakta" | "interpretasi" | "kesenjangan") dengan reason yang jelas.
4. Susun recommendations yang operasional: setiap rekomendasi WAJIB berisi temuan, kondisi, analisis, dasarPertimbangan, rekomendasi, dampak, prioritas ("tinggi" | "sedang" | "rendah"), referensiDokumen, kutipanBukti (atau "Tidak ditemukan dalam dokumen yang dianalisis"), dan optional suggestedTargetType ("node" | "indicator" | "relation" | "cascading" | "dokumen"), suggestedTargetId (hanya jika ID simpul/indikator benar-benar ada di snapshot proyek), suggestedField, suggestedValue.
5. Hitung confidence ("tinggi" | "sedang" | "rendah", score 0-100, rationale berdasar kecukupan bukti dokumen).`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: model.id,
      contents: prompt,
      config: {
        systemInstruction: STRICT_SYSTEM_INSTRUCTION,
        thinkingConfig: model.supportsThinkingLevel
          ? { thinkingLevel: mapThinkingLevel(params.thinkingPreference ?? 'MEDIUM') }
          : undefined,
        responseMimeType: 'application/json',
        responseSchema: SYNTHESIS_RESPONSE_SCHEMA,
      },
    })
  );

  const durationMs = Date.now() - started;
  const synthesized = JSON.parse(response.text ?? '{}') as Record<string, unknown>;
  const usageMeta = response.usageMetadata;

  return {
    synthesized,
    modelId: model.id,
    durationMs,
    usage: {
      inputTokens: usageMeta?.promptTokenCount ?? 0,
      outputTokens: usageMeta?.candidatesTokenCount ?? 0,
      totalTokens: usageMeta?.totalTokenCount ?? 0,
    },
  };
}
