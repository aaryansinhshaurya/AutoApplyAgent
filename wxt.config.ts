import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'AutoApplyAgent',
    description: 'Fill job applications from a profile saved on this device.',
    minimum_chrome_version: '106',
    permissions: ['storage', 'activeTab', 'scripting', 'unlimitedStorage'],
    host_permissions: ['<all_urls>'],
  },
});
