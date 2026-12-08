import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AiAnalysisType,
  AiThinkingPreference,
  TreeGenerationAction,
} from './src/types/models.ts';
import { getPublicAiConfig } from './server/aiConfig.ts';
import {
  AiServiceError,
  analyzeDocumentChunkServer,
  synthesizeAnalysisServer,
  testGeminiConnection,
} from './server/geminiService.ts';
import { generatePerformanceTreeServer } from './server/treeGeneratorService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function validateConsent(consent: unknown): boolean {
  if (!consent || typeof consent !== 'object') return false;
  const c = consent as { userConfirmedExternalTransmission?: unknown };
  return c.userConfirmedExternalTransmission === true;
}

const VALID_ANALYSIS_TYPES = new Set<string>([
  'analisis_dokumen',
  'ekstraksi_kinerja',
  'analisis_keterkaitan',
  'analisis_konsistensi',
  'analisis_kesenjangan',
  'rekomendasi_ai',
]);

const VALID_TREE_ACTIONS = new Set<string>([
  'create_new_tree',
  'generate_full_tree',
  'generate_branch',
  'generate_alternatives',
  'refine_node',
  'analyze_relations',
  'regenerate_branch',
]);

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/ai/config', (_req, res) => {
    res.json(getPublicAiConfig());
  });

  app.post('/api/ai/test-connection', async (req, res) => {
    try {
      const modelId =
        req.body && typeof req.body.modelId === 'string' ? req.body.modelId : undefined;
      const result = await testGeminiConnection(modelId);
      res.json(result);
    } catch (err) {
      if (err instanceof AiServiceError) {
        console.error('[AI test-connection]', err.errorCode, err.message);
        res.status(err.statusCode).json({
          ok: false,
          errorCode: err.errorCode,
          userMessage: err.userMessage,
          detail: err.message,
          retryable: err.retryable,
        });
        return;
      }
      res.status(500).json({
        ok: false,
        errorCode: 'INTERNAL_ERROR',
        userMessage: 'Gagal menguji koneksi Gemini API di server.',
        retryable: false,
      });
    }
  });

  app.post('/api/ai/analyze-chunk', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | null;
      if (!body || !validateConsent(body.consent)) {
        res.status(403).json({
          errorCode: 'CONSENT_REQUIRED',
          userMessage:
            'Persetujuan eksplisit pengguna diperlukan sebelum mengirimkan potongan dokumen ke layanan AI eksternal.',
          retryable: false,
        });
        return;
      }

      const analysisType = String(body.analysisType ?? '');
      if (!VALID_ANALYSIS_TYPES.has(analysisType)) {
        res.status(400).json({
          errorCode: 'INVALID_ANALYSIS_TYPE',
          userMessage: 'Jenis analisis AI tidak dikenal.',
          retryable: false,
        });
        return;
      }

      const projectId = String(body.projectId ?? '').trim();
      const chunkText = String(body.chunkText ?? '');
      if (!projectId || !chunkText.trim()) {
        res.status(400).json({
          errorCode: 'EMPTY_CHUNK',
          userMessage: 'Potongan teks dokumen atau identitas proyek tidak boleh kosong.',
          retryable: false,
        });
        return;
      }

      const chunkMeta = (body.chunkMeta ?? {}) as Record<string, unknown>;
      const result = await analyzeDocumentChunkServer({
        projectId,
        analysisType: analysisType as AiAnalysisType,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        thinkingPreference:
          typeof body.thinkingPreference === 'string'
            ? (body.thinkingPreference as AiThinkingPreference)
            : undefined,
        chunkIndex: Number(body.chunkIndex ?? 0),
        totalChunks: Math.max(1, Number(body.totalChunks ?? 1)),
        chunkText,
        chunkMeta: {
          documentId: String(chunkMeta.documentId ?? ''),
          documentName: String(chunkMeta.documentName ?? 'Dokumen'),
          category: String(chunkMeta.category ?? 'Lainnya'),
          pageOrSheetRange: String(chunkMeta.pageOrSheetRange ?? 'Tidak diketahui'),
        },
        projectContextSummary: String(body.projectContextSummary ?? ''),
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.statusCode).json({
          errorCode: err.errorCode,
          userMessage: err.userMessage,
          retryable: err.retryable,
        });
        return;
      }
      res.status(500).json({
        errorCode: 'INTERNAL_ERROR',
        userMessage: 'Terjadi kesalahan saat memproses chunk analisis AI.',
        retryable: true,
      });
    }
  });

  app.post('/api/ai/synthesize', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | null;
      if (!body || !validateConsent(body.consent)) {
        res.status(403).json({
          errorCode: 'CONSENT_REQUIRED',
          userMessage:
            'Persetujuan eksplisit pengguna diperlukan sebelum menyusun sintesis melalui layanan AI eksternal.',
          retryable: false,
        });
        return;
      }

      const analysisType = String(body.analysisType ?? '');
      if (!VALID_ANALYSIS_TYPES.has(analysisType)) {
        res.status(400).json({
          errorCode: 'INVALID_ANALYSIS_TYPE',
          userMessage: 'Jenis analisis AI tidak dikenal.',
          retryable: false,
        });
        return;
      }

      const projectId = String(body.projectId ?? '').trim();
      if (!projectId) {
        res.status(400).json({
          errorCode: 'INVALID_PROJECT',
          userMessage: 'Identitas proyek wajib disertakan.',
          retryable: false,
        });
        return;
      }

      const result = await synthesizeAnalysisServer({
        projectId,
        analysisType: analysisType as AiAnalysisType,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        thinkingPreference:
          typeof body.thinkingPreference === 'string'
            ? (body.thinkingPreference as AiThinkingPreference)
            : undefined,
        sourceDocuments: Array.isArray(body.sourceDocuments)
          ? (body.sourceDocuments as Array<{
              documentId: string;
              documentName: string;
              category: string;
              pageOrSheetCount: number;
              planningYear: string;
            }>)
          : [],
        aggregatedChunkFacts: Array.isArray(body.aggregatedChunkFacts)
          ? (body.aggregatedChunkFacts as Array<Record<string, unknown>>)
          : [],
        aggregatedObservations: Array.isArray(body.aggregatedObservations)
          ? (body.aggregatedObservations as Array<Record<string, unknown>>)
          : [],
        stage2VerifiedItems: Array.isArray(body.stage2VerifiedItems)
          ? (body.stage2VerifiedItems as Array<Record<string, unknown>>)
          : [],
        projectSnapshotJson: String(body.projectSnapshotJson ?? '{}'),
        missingDocumentCategories: Array.isArray(body.missingDocumentCategories)
          ? body.missingDocumentCategories.map(String)
          : [],
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.statusCode).json({
          errorCode: err.errorCode,
          userMessage: err.userMessage,
          retryable: err.retryable,
        });
        return;
      }
      res.status(500).json({
        errorCode: 'INTERNAL_ERROR',
        userMessage: 'Terjadi kesalahan saat menyusun sintesis akhir analisis AI.',
        retryable: true,
      });
    }
  });

  app.post('/api/ai/tree-generate', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | null;
      if (!body || !validateConsent(body.consent)) {
        res.status(403).json({
          errorCode: 'CONSENT_REQUIRED',
          userMessage:
            'Persetujuan eksplisit pengguna diperlukan sebelum mengirimkan data proyek ke AI Generator.',
          retryable: false,
        });
        return;
      }

      const action = String(body.action ?? '');
      if (!VALID_TREE_ACTIONS.has(action)) {
        res.status(400).json({
          errorCode: 'INVALID_GENERATOR_ACTION',
          userMessage: 'Mode AI Generator Pohon Kinerja tidak dikenal.',
          retryable: false,
        });
        return;
      }

      const projectId = String(body.projectId ?? '').trim();
      const inputBundleJson = String(body.inputBundleJson ?? '').trim();
      if (!projectId || !inputBundleJson) {
        res.status(400).json({
          errorCode: 'MISSING_INPUT_CONTEXT',
          userMessage: 'Konteks proyek dan sumber input generator tidak boleh kosong.',
          retryable: false,
        });
        return;
      }

      const result = await generatePerformanceTreeServer({
        projectId,
        action: action as TreeGenerationAction,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        thinkingPreference:
          typeof body.thinkingPreference === 'string'
            ? (body.thinkingPreference as AiThinkingPreference)
            : undefined,
        inputBundleJson,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.statusCode).json({
          errorCode: err.errorCode,
          userMessage: err.userMessage,
          retryable: err.retryable,
        });
        return;
      }
      res.status(500).json({
        errorCode: 'INTERNAL_ERROR',
        userMessage: 'Terjadi kesalahan saat menjalankan AI Generator Pohon Kinerja.',
        retryable: true,
      });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output tidak ditemukan.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server POHON KINERJA OPD berjalan pada port ${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Gagal menjalankan server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
