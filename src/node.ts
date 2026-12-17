import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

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

export async function findProductManifestFile(startDir?: string, maxDepth?: number): Promise<string | null> {
  const resolvedStart = path.resolve(startDir ?? process.cwd());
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
  startDir?: string,
  maxDepth?: number,
): Promise<{ filePath: string; manifest: ProductManifest }> {
  const depthLimit = resolveMaxDepth(maxDepth);
  const filePath = await findProductManifestFile(startDir, depthLimit);
  if (filePath === null) {
    const searched = path.resolve(startDir ?? process.cwd());
    throw new Error(
      `Could not find product.yaml or product.yml starting from "${searched}" within ${depthLimit} parent directories.`,
    );
  }

  const yamlText = await readFile(filePath, 'utf8');
  const manifest = parseProductYaml(yamlText);
  return { filePath, manifest };
}
