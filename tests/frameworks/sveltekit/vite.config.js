import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import browserRequirements from 'browser-requirements/vite';

// No adapter: the client and server builds are what matter here, and @sveltejs/kit 3.5's adapter logging
// fails on Node 25 (`styleText('grey')`).
export default defineConfig({ plugins: [sveltekit(), browserRequirements({ summary: 'line', report: { json: 'br.json' } })] });
