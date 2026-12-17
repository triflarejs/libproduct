import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, test } from 'rstack/test';

import { applyProductThemeToElement, getProductSection, getProductValue, parseProductYaml } from '../../src/index.ts';
import { findProductManifestFile, loadOwnProductManifest, loadProductManifest } from '../../src/node.ts';

describe('parseProductYaml', () => {
  test('parses standard fields', () => {
    const manifest = parseProductYaml(`
id: demo
name: Demo Product
version: 1.2.3
tagline: A short line.
description: A longer description.
command: demo
homepage: https://example.com
repository: https://github.com/example/demo
license: MIT
`);

    expect(manifest.id).toBe('demo');
    expect(manifest.name).toBe('Demo Product');
    expect(manifest.version).toBe('1.2.3');
    expect(manifest.tagline).toBe('A short line.');
    expect(manifest.description).toBe('A longer description.');
    expect(manifest.command).toBe('demo');
    expect(manifest.homepage).toBe('https://example.com');
    expect(manifest.repository).toBe('https://github.com/example/demo');
    expect(manifest.license).toBe('MIT');
    expect(manifest.creators).toEqual([]);
    expect(manifest.theme).toEqual({});
    expect(manifest.extra).toEqual({});
  });

  test('normalizes plain string creators and object creators', () => {
    const manifest = parseProductYaml(`
name: Demo
creators:
  - Kane Boswell
  - name: Jane Doe
    url: https://example.com/jane
    role: Designer
`);

    expect(manifest.creators).toEqual([
      { name: 'Kane Boswell' },
      { name: 'Jane Doe', url: 'https://example.com/jane', role: 'Designer' },
    ]);
  });

  test('maps theme snake_case and camelCase keys', () => {
    const snake = parseProductYaml(`
name: Demo
theme:
  accent: '#ff0000'
  accent_secondary: '#00ff00'
  background: '#000000'
  surface: '#111111'
`);
    expect(snake.theme).toEqual({
      accent: '#ff0000',
      accentSecondary: '#00ff00',
      background: '#000000',
      surface: '#111111',
    });

    const camel = parseProductYaml(`
name: Demo
theme:
  accentSecondary: '#0000ff'
`);
    expect(camel.theme).toEqual({ accentSecondary: '#0000ff' });
  });

  test('collects custom sections in extra', () => {
    const manifest = parseProductYaml(`
name: Demo
build:
  outDir: dist
  sourcemap: true
deploy:
  provider: static
`);

    expect(manifest.extra).toEqual({
      build: { outDir: 'dist', sourcemap: true },
      deploy: { provider: 'static' },
    });
  });

  test('uses author for creators and branding.colors for the theme', () => {
    const manifest = parseProductYaml(`
name: Triflare Extend
command: extend
author: Triflare
branding:
  colors:
    primary: '#FFA448'
    secondary: '#E67E22'
    tertiary: '#D46C10'
defaults:
  configFilename: extend.yml
`);

    expect(manifest.author).toBe('Triflare');
    expect(manifest.command).toBe('extend');
    expect(manifest.creators).toEqual([{ name: 'Triflare' }]);
    expect(manifest.theme).toEqual({ accent: '#FFA448', accentSecondary: '#E67E22' });
    expect(manifest.extra['branding']).toEqual({
      colors: { primary: '#FFA448', secondary: '#E67E22', tertiary: '#D46C10' },
    });
    expect(manifest.extra['defaults']).toEqual({ configFilename: 'extend.yml' });
  });

  test('explicit theme values override branding.colors', () => {
    const manifest = parseProductYaml(`
name: Demo
theme:
  accent: '#111111'
branding:
  colors:
    primary: '#FFA448'
    secondary: '#E67E22'
`);

    expect(manifest.theme).toEqual({ accent: '#111111', accentSecondary: '#E67E22' });
  });

  test('keeps a __proto__ key as data in extra without changing prototypes', () => {
    const manifest = parseProductYaml(`
name: Demo
__proto__:
  polluted: true
`);

    expect(Object.prototype.hasOwnProperty.call(manifest.extra, '__proto__')).toBe(true);
    expect(manifest.extra['__proto__']).toEqual({ polluted: true });
    expect(Object.getPrototypeOf(manifest.extra)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  test('throws on invalid input', () => {
    expect(() => parseProductYaml('')).toThrow(/must parse to an object/);
    expect(() => parseProductYaml('- one\n- two\n')).toThrow(/must parse to an object/);
    expect(() => parseProductYaml('id: demo\n')).toThrow(/"name" must be a non-empty string/);
    expect(() => parseProductYaml('name: "   "\n')).toThrow(/"name" must be a non-empty string/);
    expect(() => parseProductYaml('name: Demo\ncreators: nope\n')).toThrow(/"creators" must be a list/);
    expect(() => parseProductYaml('name: Demo\ntheme: nope\n')).toThrow(/"theme" must be an object/);
  });
});

describe('helpers', () => {
  const manifest = parseProductYaml(`
name: Demo
tagline: Demo tagline
build:
  outDir: dist
  nested:
    keep: true
    replace: old
theme:
  accent: '#ff0000'
  accent_secondary: '#00ff00'
`);

  test('getProductSection deep-merges defaults without mutating them', () => {
    const defaults = {
      outDir: 'build',
      target: 'es2022',
      nested: { keep: false, replace: 'default', added: 1 },
    };
    const section = getProductSection(manifest, 'build', defaults);

    expect(section).toEqual({
      outDir: 'dist',
      target: 'es2022',
      nested: { keep: true, replace: 'old', added: 1 },
    });
    expect(defaults).toEqual({
      outDir: 'build',
      target: 'es2022',
      nested: { keep: false, replace: 'default', added: 1 },
    });
  });

  test('getProductSection returns defaults when section is missing', () => {
    const defaults = { provider: 'none' };
    const section = getProductSection(manifest, 'deploy', defaults);
    expect(section).toEqual({ provider: 'none' });
    expect(section).not.toBe(defaults);
  });

  test('getProductSection keeps non-plain values in defaults', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const section = getProductSection(manifest, 'deploy', { createdAt, tags: new Map([['a', 'b']]) });
    expect(section.createdAt).toBe(createdAt);
    expect(section.tags.get('a')).toBe('b');
  });

  test('getProductSection ignores inherited keys for the section name', () => {
    const defaults = { provider: 'none' };
    expect(getProductSection(manifest, '__proto__', defaults)).toEqual({ provider: 'none' });
    expect(getProductSection(manifest, 'toString', defaults)).toEqual({ provider: 'none' });
  });

  test('getProductValue resolves extra and top-level paths', () => {
    expect(getProductValue(manifest, 'build.outDir', 'fallback')).toBe('dist');
    expect(getProductValue(manifest, 'build.nested.keep', false)).toBe(true);
    expect(getProductValue(manifest, 'tagline', 'fallback')).toBe('Demo tagline');
    expect(getProductValue(manifest, 'name', 'fallback')).toBe('Demo');
    expect(getProductValue(manifest, 'build.missing', 'fallback')).toBe('fallback');
    expect(getProductValue(manifest, 'missing.path', 'fallback')).toBe('fallback');
  });

  test('getProductValue ignores inherited properties', () => {
    expect(getProductValue(manifest, 'build.toString', 'fallback')).toBe('fallback');
    expect(getProductValue(manifest, 'build.constructor', 'fallback')).toBe('fallback');
    expect(getProductValue(manifest, 'build.nested.__proto__', 'fallback')).toBe('fallback');
  });

  test('getProductValue reads list entries by index', () => {
    const withCreators = parseProductYaml(`
name: Demo
creators:
  - name: Kane Boswell
    role: Maintainer
`);

    expect(getProductValue(withCreators, 'creators.0.name', 'fallback')).toBe('Kane Boswell');
    expect(getProductValue(withCreators, 'creators.0.role', 'fallback')).toBe('Maintainer');
    expect(getProductValue(withCreators, 'creators.1.name', 'fallback')).toBe('fallback');
    expect(getProductValue(withCreators, 'creators.length', 'fallback')).toBe('fallback');
  });

  test('applyProductThemeToElement sets defined CSS properties', () => {
    const set = new Map<string, string>();
    applyProductThemeToElement(manifest, {
      style: {
        setProperty: function setProperty(name: string, value: string) {
          set.set(name, value);
        },
      },
    });

    expect(set.get('--product-accent')).toBe('#ff0000');
    expect(set.get('--product-accent-secondary')).toBe('#00ff00');
    expect(set.has('--product-bg')).toBe(false);
    expect(set.has('--product-surface')).toBe(false);
  });
});

describe('node loader', () => {
  const createdDirs: string[] = [];

  afterAll(async function cleanup() {
    for (const dir of createdDirs) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  async function makeTempDir(): Promise<string> {
    const dir = await mkdtemp(path.join(tmpdir(), 'libproduct-'));
    createdDirs.push(dir);
    return dir;
  }

  test('loadProductManifest walks up parent directories', async () => {
    const root = await makeTempDir();
    await writeFile(path.join(root, 'product.yaml'), 'name: Root Product\n');
    const deep = path.join(root, 'a', 'b', 'c');
    await mkdir(deep, { recursive: true });

    const found = await findProductManifestFile(deep, 6);
    expect(found).toBe(path.join(root, 'product.yaml'));

    const loaded = await loadProductManifest(deep, 6);
    expect(loaded.filePath).toBe(path.join(root, 'product.yaml'));
    expect(loaded.manifest.name).toBe('Root Product');
  });

  test('prefers product.yaml over product.yml', async () => {
    const root = await makeTempDir();
    await writeFile(path.join(root, 'product.yaml'), 'name: From YAML\n');
    await writeFile(path.join(root, 'product.yml'), 'name: From YML\n');

    const loaded = await loadProductManifest(root);
    expect(path.basename(loaded.filePath)).toBe('product.yaml');
    expect(loaded.manifest.name).toBe('From YAML');
  });

  test('falls back to product.yml', async () => {
    const root = await makeTempDir();
    await writeFile(path.join(root, 'product.yml'), 'name: Short Extension\n');

    const loaded = await loadProductManifest(root);
    expect(path.basename(loaded.filePath)).toBe('product.yml');
    expect(loaded.manifest.name).toBe('Short Extension');
  });

  test('respects maxDepth', async () => {
    const root = await makeTempDir();
    await writeFile(path.join(root, 'product.yaml'), 'name: Too Far\n');
    const deep = path.join(root, 'a', 'b', 'c');
    await mkdir(deep, { recursive: true });

    expect(await findProductManifestFile(deep, 1)).toBe(null);
    await expect(loadProductManifest(deep, 1)).rejects.toThrow(/Could not find product\.yaml or product\.yml/);
  });

  test('rejects an invalid maxDepth', async () => {
    const root = await makeTempDir();
    await expect(findProductManifestFile(root, -1)).rejects.toThrow(RangeError);
    await expect(findProductManifestFile(root, 1.5)).rejects.toThrow(RangeError);
    await expect(loadProductManifest(root, Number.NaN)).rejects.toThrow(RangeError);
  });

  test('loads the manifest at the package root of the given module', async () => {
    const outer = await makeTempDir();
    await writeFile(path.join(outer, 'product.yaml'), 'name: Outer Product\n');

    const packageRoot = path.join(outer, 'packages', 'app');
    const moduleFile = path.join(packageRoot, 'dist', 'index.js');
    await mkdir(path.dirname(moduleFile), { recursive: true });
    await writeFile(path.join(packageRoot, 'package.json'), '{"name":"app"}\n');
    await writeFile(path.join(packageRoot, 'product.yaml'), 'name: App Package\n');

    const loaded = await loadOwnProductManifest(pathToFileURL(moduleFile));
    expect(loaded.filePath).toBe(path.join(packageRoot, 'product.yaml'));
    expect(loaded.manifest.name).toBe('App Package');
  });

  test('loadOwnProductManifest fails when the package has no manifest', async () => {
    const packageRoot = await makeTempDir();
    await writeFile(path.join(packageRoot, 'package.json'), '{"name":"app"}\n');
    const moduleUrl = pathToFileURL(path.join(packageRoot, 'index.js'));

    await expect(loadOwnProductManifest(moduleUrl)).rejects.toThrow(
      /Could not find product\.yaml or product\.yml in package/,
    );
  });

  test('loadOwnProductManifest rejects non-file URLs', async () => {
    await expect(loadOwnProductManifest('https://example.com/index.js')).rejects.toThrow(/must use the file: protocol/);
  });
});
