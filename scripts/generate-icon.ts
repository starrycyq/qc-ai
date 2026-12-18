import sharp from 'sharp';
import { readFileSync } from 'fs';
import { join } from 'path';

const svgPath = join(process.cwd(), 'public', 'icon.svg');
const pngPath = join(process.cwd(), 'public', 'icon.png');

const svgBuffer = readFileSync(svgPath);

await sharp(svgBuffer)
    .resize(256, 256)
    .png()
    .toFile(pngPath);

console.log('Icon generated:', pngPath);
