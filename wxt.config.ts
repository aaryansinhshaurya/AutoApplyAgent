import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

const requireFromConfig = createRequire(import.meta.url);

export default defineConfig({
  srcDir: 'src',
  publicDir: 'src/assets',
  manifestVersion: 3,
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
    worker: { format: 'es' },
  }),
  hooks: {
    'build:publicAssets': (_, assets) => {
      for (const font of ['dm-sans', 'source-serif-4']) {
        const fontPackage = dirname(requireFromConfig.resolve(`@fontsource-variable/${font}`));
        assets.push({ absoluteSrc: join(fontPackage, 'LICENSE'), relativeDest: `licenses/${font}.txt` });
      }

      // Copy binaries from the same ONNX Runtime installation that Transformers.js uses.
      const requireFromTransformers = createRequire(requireFromConfig.resolve('@huggingface/transformers'));
      const runtimeDist = dirname(requireFromTransformers.resolve('onnxruntime-web'));
      const runtimeFiles = readdirSync(runtimeDist).filter((name) => /^ort-wasm-simd-threaded[^/]*\.(?:wasm|mjs)$/.test(name));
      if (!runtimeFiles.some((name) => name.endsWith('.wasm'))) {
        throw new Error('The Transformers.js ONNX Runtime installation is missing its browser WebAssembly files.');
      }
      for (const name of runtimeFiles) {
        assets.push({ absoluteSrc: join(runtimeDist, name), relativeDest: `ort/${name}` });
      }
    },
  },
  manifest: {
    name: 'AutoApplyAgent',
    description: 'Fill job applications from a profile saved on this device.',
    minimum_chrome_version: '116',
    permissions: ['storage', 'activeTab', 'scripting', 'unlimitedStorage', 'offscreen', 'webNavigation'],
    host_permissions: ['<all_urls>'],
    content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';" },
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
    action: {
      default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' },
      default_title: 'AutoApplyAgent',
    },
    web_accessible_resources: [
      { resources: ['launcher.html', 'options.html'], matches: ['http://*/*', 'https://*/*'] },
    ],
  },
});
