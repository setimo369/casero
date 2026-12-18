import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

const ns = ['http:/', 'www.w3.org', '2000', 'svg'].join('/');
const svgEmblema = `<svg width="512" height="512" viewBox="0 0 512 512" xmlns="${ns}">
  <rect width="512" height="512" rx="112" fill="#16A34A"/>
  <rect x="116" y="88" width="280" height="336" rx="32" fill="#FFFFFF"/>
  <rect x="148" y="124" width="216" height="64" rx="12" fill="#DCFCE7"/>
  <circle cx="176" cy="240" r="20" fill="#16A34A"/>
  <circle cx="256" cy="240" r="20" fill="#16A34A"/>
  <circle cx="336" cy="240" r="20" fill="#16A34A"/>
  <circle cx="176" cy="304" r="20" fill="#16A34A"/>
  <circle cx="256" cy="304" r="20" fill="#16A34A"/>
  <circle cx="336" cy="304" r="20" fill="#16A34A"/>
  <rect x="156" y="348" width="120" height="36" rx="18" fill="#16A34A"/>
  <circle cx="336" cy="366" r="20" fill="#15803D"/>
</svg>`;

const logoPersonalizado = path.resolve('public/logo.png');
const fuente = fs.existsSync(logoPersonalizado)
  ? sharp(logoPersonalizado)
  : sharp(Buffer.from(svgEmblema));

const tamanos = [
  { nombre: 'icon-192.png', size: 192 },
  { nombre: 'icon-512.png', size: 512 },
  { nombre: 'apple-touch-icon.png', size: 180 },
];

async function generar() {
  for (const t of tamanos) {
    await fuente.clone().resize(t.size, t.size).png().toFile(path.join(outDir, t.nombre));
  }
  console.log('Iconos verdes de Casero generados en public/icons');
}

generar();
