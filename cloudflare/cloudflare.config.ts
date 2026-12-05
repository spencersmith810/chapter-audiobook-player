import { bindings, defineConfig } from 'cf/config';

const bucket = process.env.CHAPTER_R2_BUCKET;
const libraryDatabase = process.env.CHAPTER_D1_ID;

export default defineConfig({
  worker: {
    name: 'chapter-audiobook',
    entrypoint: './worker.mjs',
    compatibilityDate: '2026-12-04',
    workersDev: Boolean(process.env.CHAPTER_ACCESS_AUD),
    previewUrls: false,
    assets: { runWorkerFirst: ['/api/*'] },
    observability: { enabled: true, traces: { enabled: true } },
    env: {
      AUDIOBOOKS: bucket ? bindings.r2({ name: bucket }) : undefined,
      LIBRARY_DB: libraryDatabase ? bindings.d1({ id: libraryDatabase, name: 'chapter-library' }) : undefined,
      CHAPTER_AUDIO_EMAILS: bindings.text(process.env.CHAPTER_AUDIO_EMAILS ?? ''),
      CHAPTER_ACCESS_TEAM: bindings.text(process.env.CHAPTER_ACCESS_TEAM ?? ''),
      CHAPTER_ACCESS_AUD: bindings.text(process.env.CHAPTER_ACCESS_AUD ?? ''),
    },
  },
});
