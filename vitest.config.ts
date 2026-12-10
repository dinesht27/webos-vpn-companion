import { defineConfig } from 'vitest/config';

// Fake-clock tests must not advance the global test clock while other files run.
export default defineConfig({ test: { environment: 'node', restoreMocks: true, fileParallelism: false } });
