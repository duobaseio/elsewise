import { beforeAll, beforeEach } from 'vitest';
import { cdp } from 'vitest/browser';

import '../src/styles.css';

const FACES = [
  '400 14px "Public Sans Variable"',
  '500 14px "Public Sans Variable"',
  '400 12px "JetBrains Mono Variable"',
];

beforeAll(async () => {
  await Promise.all(FACES.map((face) => document.fonts.load(face)));
  await document.fonts.ready;
});

beforeEach(async () => {
  localStorage.clear();
  await cdp().send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -1, y: -1 });
});
