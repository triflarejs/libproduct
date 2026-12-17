export interface ProductCreator {
  name: string;
  url?: string;
  role?: string;
}

export interface ProductTheme {
  accent?: string;
  accentSecondary?: string;
  background?: string;
  surface?: string;
}

export interface ProductManifest {
  id?: string;
  name: string;
  version?: string;
  tagline?: string;
  description?: string;
  command?: string;
  author?: string;
  homepage?: string;
  repository?: string;
  license?: string;
  creators: ProductCreator[];
  theme: ProductTheme;
  extra: Record<string, unknown>;
}
