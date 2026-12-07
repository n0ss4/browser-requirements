import { defineConfig } from 'astro/config';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({ vite: { build: { sourcemap: 'hidden' }, plugins: [browserRequirements({ summary: 'line', report: { json: 'br.json' } })] } });
