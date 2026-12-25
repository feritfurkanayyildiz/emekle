// tools/build.mjs replaces this module, because the finished page is one file.
export const startWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
