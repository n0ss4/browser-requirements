import browserRequirements from 'browser-requirements/vite';

export default defineNuxtConfig({ telemetry: false, vite: { plugins: [browserRequirements({ summary: 'line', report: { json: 'br.json' } })] } });
