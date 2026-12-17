import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { parseProductYaml } from './parser.ts';
import type { ProductManifest } from './types.ts';

const MANIFEST_FILE_NAMES = ['product.yaml', 'product.yml'] as const;

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
  }
}

export async function findProductManifestFile(startDir?: string, maxDepth?: number): Promise<string | null> {
  const resolvedStart = path.resolve(startDir ?? process.cwd());
  const depthLimit = maxDepth ?? 6;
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
  const filePath = await findProductManifestFile(startDir, maxDepth);
  if (filePath === null) {
    const searched = path.resolve(startDir ?? process.cwd());
    throw new Error(
      `Could not find product.yaml or product.yml starting from "${searched}" within ${maxDepth ?? 6} parent directories.`,
    );
  }

  const yamlText = await readFile(filePath, 'utf8');
  const manifest = parseProductYaml(yamlText);
  return { filePath, manifest };
}
