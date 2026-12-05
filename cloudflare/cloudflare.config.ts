import { bindings, defineConfig } from 'cf/config';

const bucket = process.env.CHAPTER_R2_BUCKET;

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
      CHAPTER_ACCESS_TEAM: bindings.text(process.env.CHAPTER_ACCESS_TEAM ?? ''),
      CHAPTER_ACCESS_AUD: bindings.text(process.env.CHAPTER_ACCESS_AUD ?? ''),
    },
  },
});
