import { copyFile, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await copyFile('dist/index.html', 'NOIR8.html');
console.log('Standalone build written to NOIR8.html');
