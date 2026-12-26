import { beforeEach } from 'vitest';
import { cdp } from 'vitest/browser';
import './visual.css';

beforeEach(async () => {
  await cdp().send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -1, y: -1 });
});
