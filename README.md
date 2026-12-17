<div align="center">

<p><img src="https://github.com/triflarejs/libproduct/raw/refs/heads/alpha/assets/icon.svg" alt="Triflare LibProduct" width="96" height="96"></p>

# Triflare LibProduct

![](https://img.shields.io/github/v/release/triflarejs/libproduct)
![](https://img.shields.io/github/issues/triflarejs/libproduct)
![](https://img.shields.io/github/issues-pr/triflarejs/libproduct)
![](https://github.com/triflarejs/libproduct/actions/workflows/ci.yml/badge.svg)

_Single-source product metadata for Node and the web._

</div>

## Why

Many tools keep the same product details in several places: name, version, links, creators and colors. When one value changes, the others drift out of date. This package reads one `product.yaml` or `product.yml` file and gives you a typed manifest for Node and the browser.

## Features

- **One manifest:** Read `product.yaml` or `product.yml` into a typed `ProductManifest` object.
- **JSON schema:** Validate and autocomplete manifest files in your editor.
- **Custom sections:** Keep your own YAML sections and read them with defaults.
- **Theme colors:** Get theme colors from `theme` or fall back to `branding.colors`.
- **Browser-safe:** Apply theme colors to a page or element with CSS variables.
- **Node loader:** Load the `product.yaml` or `product.yml` that belongs to your package, resolved from your module path instead of the current directory.

## Install

```sh
npm install @triflarejs/libproduct
```

## Usage

### Parse a manifest

```ts
import { parseProductYaml } from "@triflarejs/libproduct";

const manifest = parseProductYaml(`
name: Demo Product
version: 1.2.3
tagline: A short line.
theme:
  accent: '#3B82F6'
`);

console.log(manifest.name); // "Demo Product"
```

### Load your package's manifest in Node

```ts
import { loadOwnProductManifest } from "@triflarejs/libproduct/node";

const { filePath, manifest } = await loadOwnProductManifest(import.meta.url);
console.log(filePath);
console.log(manifest.name);
```

`loadOwnProductManifest` walks up from the given module to the nearest `package.json`. It then loads `product.yaml` or `product.yml` from that package root. It does not search from the current directory. So a project that uses your package cannot replace your manifest with its own.

To load a manifest from a directory you choose, use `loadProductManifest(startDir, maxDepth?)`. The directory is required.

### Read custom sections and values

```ts
import { getProductSection, getProductValue } from "@triflarejs/libproduct";

const build = getProductSection(manifest, "build", { outDir: "dist" });
const outDir = getProductValue(manifest, "build.outDir", "dist");
```

`getProductSection` deep-merges the manifest section over the defaults and does not change the defaults. `getProductValue` reads a dotted path from a custom section or a standard field, and returns the fallback when the path is missing.

### Apply theme colors

```ts
import { applyProductThemeToElement } from "@triflarejs/libproduct";

applyProductThemeToElement(manifest, document.documentElement);
```

This sets these CSS variables when the manifest defines them:

| Variable                     | Theme key         |
| ---------------------------- | ----------------- |
| `--product-accent`           | `accent`          |
| `--product-accent-secondary` | `accentSecondary` |
| `--product-bg`               | `background`      |
| `--product-surface`          | `surface`         |

### JSON schema

The package includes a JSON schema for `product.yaml` and `product.yml` files. Point your editor at it to get autocomplete and validation:

```yaml
# yaml-language-server: $schema=https://raw.githubusercontent.com/triflarejs/libproduct/latest/product.schema.json
name: Demo Product
```

The schema is also available in the package as `@triflarejs/libproduct/schema.json`, and the package's own manifest is available as `@triflarejs/libproduct/product.yaml`.

## Compatibility

| Runtime  | Supported     |
| -------- | ------------- |
| Node.js  | v26.13+       |
| Deno     | Not supported |
| Bun      | Not supported |
| CommonJS | Not supported |

## Part of Triflare

Triflare LibProduct is part of [Triflare](https://github.com/triflarejs), building TypeScript tools for developers. See the [other products](https://github.com/triflarejs).

## Contributing

1. Fork and clone the repo
2. Install dependencies and run the checks:

   ```sh
   npm install
   npm run check   # lint, format and types
   npm test        # unit tests
   ```

3. Open a pull request against `alpha`
