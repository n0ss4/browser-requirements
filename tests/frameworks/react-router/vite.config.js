import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';
import browserRequirements from 'browser-requirements/vite';

export default defineConfig({ build: { sourcemap: 'hidden' }, plugins: [reactRouter(), browserRequirements({ summary: 'line', report: { json: 'br.json' } })] });
