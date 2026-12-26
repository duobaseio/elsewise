/**
 * Returns the platform this process runs on, named like a plugin's `daemon.targets` (e.g. `linux-x64-musl`).
 */
export function currentTarget(): string {
  return `${process.platform}-${process.arch}${musl() ? '-musl' : ''}`;
}

function musl(): boolean {
  if (process.platform !== 'linux') {
    return false;
  }

  const { header } = process.report.getReport() as { header: { glibcVersionRuntime?: string } };
  return header.glibcVersionRuntime === undefined;
}
