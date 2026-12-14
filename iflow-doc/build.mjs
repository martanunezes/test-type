// Empaqueta la app en un único HTML autocontenido: dist/iflow-doc.html
// Uso: node build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
let html = readFileSync(join(root, 'index.html'), 'utf8');

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
  '<style>\n' + readFileSync(join(root, href), 'utf8') + '\n</style>');

html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
  const code = readFileSync(join(root, src), 'utf8');
  if (/<\/script/i.test(code)) throw new Error(src + ' contiene "</script"');
  return '<script>\n' + code + '\n</script>';
});

// En el fichero único los scripts van en línea; se mantiene connect-src 'none' (sin red).
html = html.replace(/script-src 'self'/, "script-src 'unsafe-inline'")
  .replace(/style-src 'self' 'unsafe-inline'/, "style-src 'unsafe-inline'")
  .replace(/img-src 'self' data: blob:/, 'img-src data: blob:')
  .replace(/frame-src 'self' about:/, 'frame-src about:');

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'iflow-doc.html'), html);
console.log('dist/iflow-doc.html', (html.length / 1024).toFixed(0) + ' KB');
