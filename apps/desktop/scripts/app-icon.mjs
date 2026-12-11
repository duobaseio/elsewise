/**
 * Draws the app icons in build/ from the brand icon: icon.mac.png in the macOS icon shape with its margin, and
 * icon.png in the same shape edge to edge for Windows and Linux. electron-builder makes the .icns and .ico from them.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, '../../../brand/elsewise-dark-icon.svg');
const build = path.resolve(here, '../build');

const CANVAS = 1024;
const MAC_SHAPE = 824;
const CORNER_RATIO = 185.4 / 824;

const CONTINUOUS_CORNER = [
  ['L', [1.52866471, 0]],
  ['C', [1.08849323, 0], [0.86840689, 0], [0.66993427, 0.065496]],
  ['L', [0.63149399, 0.074911]],
  ['C', [0.37282392, 0.16905899], [0.16905899, 0.37282401], [0.074911, 0.63149399]],
  ['L', [0.065496, 0.66993397]],
  ['C', [0, 0.86840701], [0, 1.08849299], [0, 1.52866483]],
];

function shapePath(inset, size) {
  const radius = size * CORNER_RATIO;
  const near = inset;
  const far = inset + size;
  const corners = [
    ([u, v]) => [far - u * radius, near + v * radius],
    ([u, v]) => [far - v * radius, far - u * radius],
    ([u, v]) => [near + u * radius, far - v * radius],
    ([u, v]) => [near + v * radius, near + u * radius],
  ];

  const commands = corners.flatMap((place) =>
    CONTINUOUS_CORNER.map(
      ([command, ...points]) => `${command}${points.map((point) => place(point).join(' ')).join(' ')}`,
    ),
  );
  return `M${commands.join('').slice(1)}Z`;
}

async function draw(file, size) {
  const inset = (CANVAS - size) / 2;
  const art = (await readFile(source)).toString('base64');
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}">
      <clipPath id="shape"><path d="${shapePath(inset, size)}"/></clipPath>
      <image clip-path="url(#shape)" x="${inset}" y="${inset}" width="${size}" height="${size}"
        href="data:image/svg+xml;base64,${art}"/>
    </svg>`;

  await sharp(Buffer.from(svg)).png().toFile(path.join(build, file));
  console.log(`[app-icon] drew build/${file}`);
}

await draw('icon.mac.png', MAC_SHAPE);
await draw('icon.png', CANVAS);
