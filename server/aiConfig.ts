import type { AiBackendConfigResponse, AiModelOption } from '../src/types/models.ts';

/**
 * Konfigurasi model AI terpusat di sisi server.
 * Mengganti atau menambah model cukup dilakukan di sini atau melalui variabel lingkungan GEMINI_MODEL.
 */
export const AI_MODEL_CATALOG: AiModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Standar Utama)',
    description:
      'Model penalaran seimbang untuk analisis keterkaitan, konsistensi lintas dokumen, dan perumusan rekomendasi kinerja OPD.',
    tier: 'standard',
    supportsThinkingLevel: true,
    recommendedFor: 'Analisis lengkap Renstra, IKU, Keterkaitan, dan Konsistensi',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Ringan & Cepat)',
    description:
      'Model berkecepatan tinggi dengan konsumsi token minimal untuk ekstraksi cepat per chunk atau uji koneksi.',
    tier: 'lite',
    supportsThinkingLevel: true,
    recommendedFor: 'Ekstraksi awal dokumen panjang dan penghematan kuota',
  },
];

export const AI_LIMITS = {
  defaultChunkSizeChars: 8000,
  minChunkSizeChars: 2500,
  maxChunkSizeChars: 18000,
  defaultMaxChunksPerRun: 6,
  maxChunksHardCap: 12,
  maxSinglePayloadChars: 24000,
};

export function getDefaultModelId(): string {
  const fromEnv = (process.env.GEMINI_MODEL ?? '').trim();
  if (fromEnv && AI_MODEL_CATALOG.some((m) => m.id === fromEnv)) {
    return fromEnv;
  }
  return 'gemini-4-hydrogen';
}

export function resolveConfiguredModel(requestedModelId?: string): AiModelOption {
  const candidate = (requestedModelId ?? '').trim();
  const matched = AI_MODEL_CATALOG.find((m) => m.id === candidate);
  if (matched) return matched;
  const fallbackId = getDefaultModelId();
  return AI_MODEL_CATALOG.find((m) => m.id === fallbackId) ?? AI_MODEL_CATALOG[0];
}

export function getPublicAiConfig(): AiBackendConfigResponse {
  const rawKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const keyPresent = Boolean(rawKey && rawKey !== 'MY_GEMINI_API_KEY');
  return {
    serverKeyConfigured: keyPresent,
    defaultModelId: getDefaultModelId(),
    models: AI_MODEL_CATALOG,
    defaultChunkSizeChars: AI_LIMITS.defaultChunkSizeChars,
    minChunkSizeChars: AI_LIMITS.minChunkSizeChars,
    maxChunkSizeChars: AI_LIMITS.maxChunkSizeChars,
    defaultMaxChunksPerRun: AI_LIMITS.defaultMaxChunksPerRun,
    maxChunksHardCap: AI_LIMITS.maxChunksHardCap,
  };
}
