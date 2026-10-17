import { defineConfig, type Plugin } from 'vitest/config';

// Inline the built JS and CSS into index.html so the game ships as one file
// that runs when double-clicked. Browsers refuse to load module scripts from
// file:// URLs, so a separate .js file would leave a blank page.
function singleFile(): Plugin {
  return {
    name: 'single-file',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
      if (!html || html.type !== 'asset') return;
      let source = String(html.source);
      for (const file of Object.values(bundle)) {
        const tagPattern = (attr: string): RegExp =>
          new RegExp(`<[^>]+${attr}="[^"]*${file.fileName.replace(/[.]/g, '\\.')}"[^>]*>(</script>)?`);
        if (file.type === 'chunk') {
          // Split "</script" so the inlined code can't close its own tag.
          const code = file.code.replace(/<\/script/gi, '<\\/script');
          source = source.replace(tagPattern('src'), () => `<script type="module">${code}</script>`);
          delete bundle[file.fileName];
        } else if (file.fileName.endsWith('.css')) {
          source = source.replace(tagPattern('href'), () => `<style>${String(file.source)}</style>`);
          delete bundle[file.fileName];
        }
      }
      html.source = source;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [singleFile()],
  build: { modulePreload: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
