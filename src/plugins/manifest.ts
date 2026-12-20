import {
  API_VERSION,
  PERMISSIONS,
  PLACEMENTS,
  type Permission,
  type Placement,
  type PluginManifest,
  type SettingField,
  type SettingValues,
} from '../plugin-api/types.ts';

export type ManifestResult =
  { ok: true; manifest: PluginManifest } | { ok: false; errors: string[] };

const ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SETTING_KEY = /^[a-z][A-Za-z0-9]{0,39}$/;
const HOST = /^https:\/\/(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const LOCAL_HOST = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;

export const WIDGET_WIDTH = { min: 120, max: 640, default: 320 };

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A path inside the package: relative, forward slashes, no way out of the folder. */
const isPackagePath = (value: string) =>
  /^[\w@.-]+(?:\/[\w@.-]+)*$/.test(value) && !value.split('/').some((part) => /^\.+$/.test(part));

/** Checks an untrusted `plugin.json`. Unknown fields are ignored so newer manifests still load. */
export function parseManifest(json: unknown): ManifestResult {
  if (!isObject(json)) return { ok: false, errors: ['plugin.json must contain a JSON object.'] };
  const errors: string[] = [];

  const text = (field: string, max: number, required: boolean): string => {
    const value = json[field];
    if (value === undefined && !required) return '';
    if (typeof value === 'string' && value.length <= max && (value.trim() || !required)) {
      return value.trim();
    }
    errors.push(`"${field}" must be text of at most ${max} characters.`);
    return '';
  };

  const id = text('id', 64, true);
  if (id && !ID.test(id)) {
    errors.push('"id" may only contain lowercase letters, digits, dots and hyphens.');
  }
  const version = text('version', 32, true);
  if (version && !VERSION.test(version)) errors.push('"version" must look like 1.2.3.');

  const { apiVersion } = json;
  if (typeof apiVersion !== 'number' || !Number.isInteger(apiVersion) || apiVersion < 1) {
    errors.push(`"apiVersion" must be a whole number. The current version is ${API_VERSION}.`);
  } else if (apiVersion > API_VERSION) {
    errors.push(`This plugin needs plugin API ${apiVersion}. Update Atria to use it.`);
  }

  const entry = text('entry', 200, true);
  if (entry && !isPackagePath(entry)) errors.push('"entry" must be a path inside the plugin.');
  const icon = text('icon', 200, false);
  if (icon && !(isPackagePath(icon) && /\.(svg|png|webp)$/.test(icon))) {
    errors.push('"icon" must be an SVG, PNG or WebP file inside the plugin.');
  }
  const homepage = text('homepage', 300, false);
  if (homepage && URL.parse(homepage)?.protocol !== 'https:') {
    errors.push('"homepage" must be an https address.');
  }

  const permissions = parsePermissions(json.permissions, errors);
  const hosts = parseHosts(json.hosts, permissions, errors);
  const widget = parseWidget(json.widget, errors);
  const settings = parseSettings(json.settings, errors);
  const name = text('name', 60, true);
  const description = text('description', 200, false);
  const author = text('author', 100, false);

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    manifest: {
      id,
      name,
      version,
      apiVersion: apiVersion as number,
      entry,
      description,
      author,
      permissions,
      hosts,
      settings,
      ...(homepage && { homepage }),
      ...(icon && { icon }),
      ...(widget && { widget }),
    },
  };
}

function parsePermissions(value: unknown, errors: string[]): Permission[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push('"permissions" must be a list.');
    return [];
  }
  for (const item of value) {
    if (!PERMISSIONS.includes(item)) errors.push(`Unknown permission ${JSON.stringify(item)}.`);
  }
  return [...new Set(value as Permission[])];
}

function parseHosts(value: unknown, permissions: Permission[], errors: string[]): string[] {
  const usesNetwork = permissions.includes('network');
  const isEmpty = value === undefined || (Array.isArray(value) && !value.length);
  if (isEmpty && !usesNetwork) return [];
  if (!Array.isArray(value) || isEmpty) {
    errors.push('"hosts" must list the addresses the plugin contacts.');
    return [];
  }
  if (!usesNetwork) errors.push('"hosts" needs the "network" permission.');
  for (const host of value) {
    if (typeof host !== 'string' || !(HOST.test(host) || LOCAL_HOST.test(host))) {
      errors.push(`Host ${JSON.stringify(host)} must look like https://api.example.com.`);
    }
  }
  return [...new Set(value as string[])];
}

function parseWidget(value: unknown, errors: string[]): PluginManifest['widget'] {
  if (value === undefined) return undefined;
  if (!isObject(value)) {
    errors.push('"widget" must be an object.');
    return undefined;
  }
  const { placement = 'above-search', width = WIDGET_WIDTH.default } = value;
  if (!PLACEMENTS.includes(placement as Placement)) {
    errors.push(`"widget.placement" must be one of ${PLACEMENTS.join(', ')}.`);
  }
  const { min, max } = WIDGET_WIDTH;
  if (typeof width !== 'number' || !(width >= min && width <= max)) {
    errors.push(`"widget.width" must be a number from ${min} to ${max}.`);
  }
  return { placement: placement as Placement, width: width as number };
}

function parseSettings(value: unknown, errors: string[]): SettingField[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push('"settings" must be a list.');
    return [];
  }
  const seen = new Set<string>();
  return value.flatMap((raw, index) => {
    const field = parseSetting(raw);
    if (!field || seen.has(field.key)) {
      errors.push(
        `Setting ${index + 1} needs a unique "key", a "label", a known "type" and a matching "default".`,
      );
      return [];
    }
    seen.add(field.key);
    return [field];
  });
}

function parseSetting(raw: unknown): SettingField | null {
  if (!isObject(raw)) return null;
  const { key, type, label, description } = raw;
  if (typeof key !== 'string' || !SETTING_KEY.test(key)) return null;
  if (typeof label !== 'string' || !label.trim() || label.length > 80) return null;
  const base = {
    key,
    label,
    ...(typeof description === 'string' && { description: description.slice(0, 200) }),
  };

  const build = (): SettingField | null => {
    switch (type) {
      case 'boolean':
        return { ...base, type, default: raw.default as boolean };
      case 'text':
        return { ...base, type, default: raw.default as string };
      case 'number':
        return {
          ...base,
          type,
          default: raw.default as number,
          ...(typeof raw.min === 'number' && { min: raw.min }),
          ...(typeof raw.max === 'number' && { max: raw.max }),
        };
      case 'select': {
        if (!Array.isArray(raw.options)) return null;
        const options = raw.options.filter(
          (option): option is { value: string; label: string } =>
            isObject(option) &&
            typeof option.value === 'string' &&
            typeof option.label === 'string',
        );
        if (options.length !== raw.options.length) return null;
        return { ...base, type, options, default: raw.default as string };
      }
      default:
        return null;
    }
  };
  const field = build();
  return field && isValidValue(field, field.default) ? field : null;
}

export function isValidValue(field: SettingField, value: unknown): boolean {
  switch (field.type) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'text':
      return typeof value === 'string' && value.length <= 1000;
    case 'number':
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= (field.min ?? -Infinity) &&
        value <= (field.max ?? Infinity)
      );
    case 'select':
      return field.options.some((option) => option.value === value);
  }
}

/**
 * Combines stored values with the manifest. A value the current manifest no longer accepts falls
 * back to its default, but stays in storage in case a later version accepts it again.
 */
export function resolveConfig(fields: SettingField[], stored: unknown): SettingValues {
  const values = isObject(stored) ? stored : {};
  return Object.fromEntries(
    fields.map((field) => {
      const value = Object.hasOwn(values, field.key) ? values[field.key] : undefined;
      return [field.key, isValidValue(field, value) ? (value as never) : field.default];
    }),
  );
}
