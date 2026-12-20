/**
 * The public plugin API, version 1. This file is the contract: plugins may rely on everything
 * here and on nothing else. See docs/plugin-api.md.
 */
export const API_VERSION = 1;

export const PLACEMENTS = [
  'above-search',
  'below-search',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
] as const;
export type Placement = (typeof PLACEMENTS)[number];

export const PERMISSIONS = ['network', 'bookmarks', 'links'] as const;
export type Permission = (typeof PERMISSIONS)[number];

interface SettingBase<Type extends string, Value> {
  key: string;
  type: Type;
  label: string;
  description?: string;
  default: Value;
}
export type SettingField =
  | SettingBase<'boolean', boolean>
  | SettingBase<'text', string>
  | (SettingBase<'number', number> & { min?: number; max?: number })
  | (SettingBase<'select', string> & { options: { value: string; label: string }[] });

export type SettingValue = boolean | string | number;
export type SettingValues = Record<string, SettingValue>;

/** The validated contents of `plugin.json`. See docs/plugin-manifest.md. */
export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
  entry: string;
  description: string;
  author: string;
  homepage?: string;
  icon?: string;
  permissions: Permission[];
  /** Origins that `atria.network.fetch` may reach. Requires the `network` permission. */
  hosts: string[];
  widget?: { placement: Placement; width: number };
  settings: SettingField[];
}

export interface PluginTheme {
  /** Whether the plugin sits on a light or a dark background. */
  scheme: 'light' | 'dark';
  colors: { ink: string; inkSoft: string; surface: string; line: string; accent: string };
}

export interface Bookmark {
  title: string;
  url: string;
}

export interface NetworkRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}
export interface NetworkResponse {
  ok: boolean;
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface AtriaEvents {
  /** The user changed this plugin's settings. Carries all current values. */
  settings: SettingValues;
  theme: PluginTheme;
  /** A stored value changed, in this tab or another one. `value` is undefined after removal. */
  storage: { key: string; value: unknown };
}

export interface AtriaApi {
  readonly apiVersion: number;
  readonly plugin: { readonly id: string; readonly name: string; readonly version: string };
  readonly ui: {
    /** Shows the plugin's widget and returns the element to render into. */
    registerWidget(): HTMLElement;
  };
  readonly settings: { get(): SettingValues };
  readonly theme: { get(): PluginTheme };
  /** Private to this plugin. Values must be JSON-serializable. */
  readonly storage: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
    keys(): Promise<string[]>;
  };
  /** Needs the `network` permission. */
  readonly network: { fetch(url: string, request?: NetworkRequest): Promise<NetworkResponse> };
  /** Needs the `bookmarks` permission. */
  readonly bookmarks: { list(): Promise<Bookmark[]> };
  /** Needs the `links` permission, and only works in response to a click or key press. */
  readonly links: { open(url: string, options?: { newTab?: boolean }): Promise<void> };
  /** Subscribes to an event and returns a function that unsubscribes. */
  on<K extends keyof AtriaEvents>(event: K, listener: (data: AtriaEvents[K]) => void): () => void;
}

/** The default export of a plugin's entry module. */
export interface AtriaPlugin {
  activate(atria: AtriaApi): void | Promise<void>;
  /** Called when the plugin is turned off or removed. Not called when the tab closes. */
  deactivate?(): void | Promise<void>;
}
