import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseProductYaml } from './parser.ts';
import type { ProductManifest } from './types.ts';

const MANIFEST_FILE_NAMES = ['product.yaml', 'product.yml'] as const;
const DEFAULT_MAX_DEPTH = 6;

function isMissingFileError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  return error.code === 'ENOENT' || error.code === 'ENOTDIR';
}

function resolveMaxDepth(maxDepth: number | undefined): number {
  const value = maxDepth ?? DEFAULT_MAX_DEPTH;
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`Invalid maxDepth: ${String(maxDepth)} must be a non-negative integer.`);
  }
  return value;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch (error) {
    if (isMissingFileError(error)) {
      return false;
    }
    throw error;
  }
}

export async function findProductManifestFile(startDir: string, maxDepth?: number): Promise<string | null> {
  const resolvedStart = path.resolve(startDir);
  const depthLimit = resolveMaxDepth(maxDepth);
  let currentDir = resolvedStart;

  for (let depth = 0; depth <= depthLimit; depth += 1) {
    for (const fileName of MANIFEST_FILE_NAMES) {
      const candidate = path.join(currentDir, fileName);
      if (await fileExists(candidate)) {
        return candidate;
      }
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      break;
    }
    currentDir = parentDir;
  }

  return null;
}

export async function loadProductManifest(
  startDir: string,
  maxDepth?: number,
): Promise<{ filePath: string; manifest: ProductManifest }> {
  const depthLimit = resolveMaxDepth(maxDepth);
  const filePath = await findProductManifestFile(startDir, depthLimit);
  if (filePath === null) {
    const searched = path.resolve(startDir);
    throw new Error(
      `Could not find product.yaml or product.yml starting from "${searched}" within ${depthLimit} parent directories.`,
    );
  }

  return readManifestFile(filePath);
}

async function readManifestFile(filePath: string): Promise<{ filePath: string; manifest: ProductManifest }> {
  const yamlText = await readFile(filePath, 'utf8');
  const manifest = parseProductYaml(yamlText);
  return { filePath, manifest };
}

async function findPackageRoot(startDir: string): Promise<string | null> {
  let currentDir = path.resolve(startDir);

  while (true) {
    if (await fileExists(path.join(currentDir, 'package.json'))) {
      return currentDir;
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      return null;
    }
    currentDir = parentDir;
  }
}

function moduleDirectory(moduleUrl: string | URL): string {
  let url: URL;
  try {
    url = moduleUrl instanceof URL ? moduleUrl : new URL(moduleUrl);
  } catch (error) {
    throw new Error(`Invalid module URL: "${String(moduleUrl)}".`, { cause: error });
  }
  if (url.protocol !== 'file:') {
    throw new Error(`Invalid module URL: "${url.href}" must use the file: protocol.`);
  }
  return path.dirname(fileURLToPath(url));
}

// Load the manifest that belongs to the package of the given module.
// Pass import.meta.url from the package that owns the manifest.
export async function loadOwnProductManifest(
  moduleUrl: string | URL,
): Promise<{ filePath: string; manifest: ProductManifest }> {
  const startDir = moduleDirectory(moduleUrl);
  const packageRoot = await findPackageRoot(startDir);
  if (packageRoot === null) {
    throw new Error(`Could not find package.json above "${startDir}".`);
  }

  for (const fileName of MANIFEST_FILE_NAMES) {
    const candidate = path.join(packageRoot, fileName);
    if (await fileExists(candidate)) {
      return readManifestFile(candidate);
    }
  }

  throw new Error(`Could not find product.yaml or product.yml in package "${packageRoot}".`);
}
