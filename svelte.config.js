import preprocess from "svelte-preprocess";
import vercel from "@sveltejs/adapter-vercel";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  kit: {
    // Same Node major as before (the 1.x adapter picked it from the build's Node). Newer adapters throw on Node >= 22 unless it is explicit.
    // Route-level `config` (e.g. maxDuration in src/routes/api/transcribe/+server.js) needs adapter-vercel >= 2.
    adapter: vercel({ runtime: `nodejs${process.version.slice(1).split('.')[0]}.x` }),
  },
  preprocess: [
    preprocess({
      scss: {
        prependData: '@use "src/variables.scss" as *;',
      },
    }),
  ],
  onwarn: (warning, handler) => {
    if (warning.code.startsWith('a11y-click-events-have-key-events')) return;
    if (warning.code === 'css-unused-selector') return;
    handler(warning);
  }
};

export default config;
