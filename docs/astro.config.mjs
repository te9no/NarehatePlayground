// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';

function normalizeBase(input) {
	if (!input) return '/';
	if (input === '/') return '/';
	const withLeadingSlash = input.startsWith('/') ? input : `/${input}`;
	return withLeadingSlash.endsWith('/') ? withLeadingSlash.slice(0, -1) : withLeadingSlash;
}

const SITE = process.env.PUBLIC_SITE ?? 'https://te9no.github.io';
const BASE = normalizeBase(process.env.PUBLIC_BASE ?? '/NarehatePlayground');

export default defineConfig({
	site: SITE,
	base: BASE,
	integrations: [mdx()],
	// Keep the spaces between inline elements; the Astro 7 default ('jsx') removes them.
	compressHTML: true,
	vite: {
		build: {
			// Without a target the CSS minifier drops prefixes such as -webkit-backdrop-filter.
			cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
		},
	},
});
