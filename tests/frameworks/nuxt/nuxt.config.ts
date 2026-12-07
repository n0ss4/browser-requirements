import browserRequirements from 'browser-requirements/vite';

export default defineNuxtConfig({ telemetry: false, sourcemap: { client: 'hidden' }, vite: { plugins: [browserRequirements({ summary: 'line', report: { json: 'br.json' } })] } });
