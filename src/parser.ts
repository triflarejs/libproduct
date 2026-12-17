import { parse } from 'yaml';

import type { ProductCreator, ProductManifest, ProductTheme } from './types.ts';

const STANDARD_FIELDS = new Set([
  'id',
  'name',
  'version',
  'tagline',
  'description',
  'command',
  'author',
  'homepage',
  'repository',
  'license',
  'creators',
  'theme',
]);

const STANDARD_STRING_FIELDS = [
  'id',
  'version',
  'tagline',
  'description',
  'command',
  'author',
  'homepage',
  'repository',
  'license',
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

// Define own properties so keys like "__proto__" stay data and do not change the prototype.
function setOwnProperty(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function readOptionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`Invalid product manifest: "${field}" must be a string.`);
  }
  return value;
}

function normalizeCreator(entry: unknown, index: number): ProductCreator {
  if (typeof entry === 'string') {
    const name = entry.trim();
    if (name.length === 0) {
      throw new Error(`Invalid product manifest: "creators[${index}]" must not be empty.`);
    }
    return { name };
  }

  if (!isPlainObject(entry)) {
    throw new Error(`Invalid product manifest: "creators[${index}]" must be a string or an object.`);
  }

  const name = entry['name'];
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new Error(`Invalid product manifest: "creators[${index}].name" must be a non-empty string.`);
  }

  const creator: ProductCreator = { name: name.trim() };
  const url = readOptionalString(entry['url'], `creators[${index}].url`);
  if (url !== undefined) {
    creator.url = url;
  }
  const role = readOptionalString(entry['role'], `creators[${index}].role`);
  if (role !== undefined) {
    creator.role = role;
  }
  return creator;
}

function normalizeCreators(value: unknown): ProductCreator[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error('Invalid product manifest: "creators" must be a list.');
  }
  return value.map(function mapCreator(entry, index) {
    return normalizeCreator(entry, index);
  });
}

function readBrandingColor(branding: unknown, colorKey: string): string | undefined {
  if (!isPlainObject(branding)) {
    return undefined;
  }
  const colors = branding['colors'];
  if (!isPlainObject(colors)) {
    return undefined;
  }
  const value = colors[colorKey];
  return typeof value === 'string' ? value : undefined;
}

function normalizeTheme(value: unknown, branding: unknown): ProductTheme {
  let theme: ProductTheme = {};
  if (value !== undefined && value !== null) {
    if (!isPlainObject(value)) {
      throw new Error('Invalid product manifest: "theme" must be an object.');
    }
    const accent = readOptionalString(value['accent'], 'theme.accent');
    if (accent !== undefined) {
      theme.accent = accent;
    }

    const rawAccentSecondary = value['accentSecondary'] ?? value['accent_secondary'];
    const accentSecondary = readOptionalString(rawAccentSecondary, 'theme.accentSecondary');
    if (accentSecondary !== undefined) {
      theme.accentSecondary = accentSecondary;
    }

    const background = readOptionalString(value['background'], 'theme.background');
    if (background !== undefined) {
      theme.background = background;
    }

    const surface = readOptionalString(value['surface'], 'theme.surface');
    if (surface !== undefined) {
      theme.surface = surface;
    }
  }

  // Fall back to branding.colors when the theme does not set these colors.
  if (theme.accent === undefined) {
    const primary = readBrandingColor(branding, 'primary');
    if (primary !== undefined) {
      theme = { ...theme, accent: primary };
    }
  }
  if (theme.accentSecondary === undefined) {
    const secondary = readBrandingColor(branding, 'secondary');
    if (secondary !== undefined) {
      theme = { ...theme, accentSecondary: secondary };
    }
  }

  return theme;
}

export function parseProductYaml(yamlText: string): ProductManifest {
  if (typeof yamlText !== 'string') {
    throw new Error('Invalid product manifest: YAML input must be a string.');
  }

  let parsed: unknown;
  try {
    parsed = parse(yamlText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid product manifest: YAML could not be parsed: ${message}`, { cause: error });
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Invalid product manifest: YAML must parse to an object.');
  }

  const rawName = parsed['name'];
  if (typeof rawName !== 'string' || rawName.trim().length === 0) {
    throw new Error('Invalid product manifest: "name" must be a non-empty string.');
  }

  const rawAuthor = readOptionalString(parsed['author'], 'author');
  let creators = normalizeCreators(parsed['creators']);
  if (creators.length === 0 && rawAuthor !== undefined && rawAuthor.trim().length > 0) {
    // Manifests that only set "author" still get a creator entry.
    creators = [{ name: rawAuthor.trim() }];
  }

  const manifest: ProductManifest = {
    name: rawName.trim(),
    creators,
    theme: normalizeTheme(parsed['theme'], parsed['branding']),
    extra: {},
  };

  for (const field of STANDARD_STRING_FIELDS) {
    const value = readOptionalString(parsed[field], field);
    if (value !== undefined) {
      manifest[field] = value;
    }
  }

  for (const key of Object.keys(parsed)) {
    if (!STANDARD_FIELDS.has(key)) {
      setOwnProperty(manifest.extra, key, parsed[key]);
    }
  }

  return manifest;
}

function isMergeableObject(value: unknown): value is Record<string, unknown> {
  return isPlainObject(value);
}

function deepClone<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(function cloneItem(item: unknown): unknown {
      return deepClone(item);
    }) as T;
  }
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      setOwnProperty(result, key, deepClone(value[key]));
    }
    return result as T;
  }
  return value;
}

function deepMerge<T extends Record<string, unknown>>(base: T, override: Record<string, unknown>): T {
  const result: Record<string, unknown> = deepClone(base);
  for (const key of Object.keys(override)) {
    const nextValue = override[key];
    const currentValue = hasOwn(result, key) ? result[key] : undefined;
    if (isMergeableObject(currentValue) && isMergeableObject(nextValue)) {
      setOwnProperty(result, key, deepMerge(currentValue, nextValue));
    } else {
      setOwnProperty(result, key, deepClone(nextValue));
    }
  }
  return result as T;
}

export function getProductSection<T extends Record<string, unknown>>(
  manifest: ProductManifest,
  sectionKey: string,
  defaults: T,
): T {
  if (!hasOwn(manifest.extra, sectionKey) || !isPlainObject(manifest.extra[sectionKey])) {
    return deepClone(defaults);
  }
  return deepMerge(defaults, manifest.extra[sectionKey]);
}

export function getProductValue<T>(manifest: ProductManifest, dottedPath: string, fallback: T): T {
  const segments = dottedPath.split('.');
  const first = segments[0];
  if (first === undefined || first.length === 0) {
    return fallback;
  }

  let current: unknown;
  if (hasOwn(manifest.extra, first)) {
    current = manifest.extra[first];
  } else if (hasOwn(manifest, first)) {
    current = (manifest as unknown as Record<string, unknown>)[first];
  } else {
    return fallback;
  }

  for (let index = 1; index < segments.length; index += 1) {
    const segment = segments[index];
    if (segment === undefined) {
      return fallback;
    }
    if (Array.isArray(current)) {
      if (!hasOwn(current, segment)) {
        return fallback;
      }
      current = current[Number(segment)];
    } else if (isPlainObject(current)) {
      if (!hasOwn(current, segment)) {
        return fallback;
      }
      current = current[segment];
    } else {
      return fallback;
    }
  }

  if (current === undefined) {
    return fallback;
  }
  return current as T;
}

export function applyProductThemeToElement(
  manifest: ProductManifest,
  target: { style: { setProperty: (name: string, value: string) => void } },
): void {
  const { accent, accentSecondary, background, surface } = manifest.theme;
  if (accent !== undefined) {
    target.style.setProperty('--product-accent', accent);
  }
  if (accentSecondary !== undefined) {
    target.style.setProperty('--product-accent-secondary', accentSecondary);
  }
  if (background !== undefined) {
    target.style.setProperty('--product-bg', background);
  }
  if (surface !== undefined) {
    target.style.setProperty('--product-surface', surface);
  }
}
