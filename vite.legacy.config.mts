import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vite.config';
export default mergeConfig(base, defineConfig({ build: { rollupOptions: { input: 'legacy.html' } } }));
