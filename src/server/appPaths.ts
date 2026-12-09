import path from 'node:path';

/**
 * Resolves the application root directory consistently across:
 * - TypeScript source execution (`tsx server.ts`, where `__dirname` is `<repo>`)
 * - Compiled ESM production bundle (`node dist/server.mjs`, where `__dirname` is `<repo>/dist`)
 * - Explicit container/VM override via `APP_ROOT` environment variable
 */
export function resolveAppRoot(currentDir: string, envAppRoot?: string): string {
  const override = envAppRoot?.trim();
  if (override) {
    return path.resolve(override);
  }
  const normalized = path.resolve(currentDir);
  return path.basename(normalized) === 'dist' ? path.resolve(normalized, '..') : normalized;
}

export interface ResolvedServerPaths {
  appRoot: string;
  closedLoopDir: string;
  closedLoopCacheDir: string;
  publicDir: string;
  distDir: string;
}

export function resolveServerPaths(
  currentDir: string,
  envAppRoot?: string
): ResolvedServerPaths {
  const appRoot = resolveAppRoot(currentDir, envAppRoot);
  return {
    appRoot,
    closedLoopDir: path.resolve(appRoot, '.closed-loop-dist'),
    closedLoopCacheDir: path.resolve(appRoot, '.closed-loop-cache'),
    publicDir: path.resolve(appRoot, 'public'),
    distDir: path.resolve(appRoot, 'dist'),
  };
}
