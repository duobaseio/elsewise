import { afterEach, expect, test, vi } from 'vitest';
import { currentTarget } from './target';

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  { platform: 'darwin', arch: 'arm64', glibc: undefined, target: 'darwin-arm64' },
  { platform: 'win32', arch: 'x64', glibc: undefined, target: 'win32-x64' },
  { platform: 'linux', arch: 'x64', glibc: '2.39', target: 'linux-x64' },
  { platform: 'linux', arch: 'x64', glibc: undefined, target: 'linux-x64-musl' },
])('names $platform on $arch with glibc $glibc $target', ({ platform, arch, glibc, target }) => {
  vi.stubGlobal('process', {
    platform,
    arch,
    report: { getReport: () => ({ header: { glibcVersionRuntime: glibc } }) },
  });

  expect(currentTarget()).toBe(target);
});
