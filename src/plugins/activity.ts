import { KEYS, read, write } from '../core/storage.ts';
import { listInstalled } from './registry.ts';

/**
 * Which sites each plugin's requests went to, so people can check what a plugin with "network"
 * does instead of taking it on trust. Only the host, a count per day and the last time are kept:
 * never addresses, headers or bodies. The record stays in this browser, is not in backups, and
 * goes with the plugin.
 */
export interface HostActivity {
  /** When the last request to this host was made, in milliseconds. */
  last: number;
  /** Per UTC day (`YYYY-MM-DD`): requests sent, and requests refused or whose answer was withheld. */
  days: Record<string, { sent: number; refused: number }>;
}

export type NetworkActivity = Record<string, HostActivity>;

export type Outcome = 'sent' | 'refused';

export const ACTIVITY_DAYS = 7;
export const ACTIVITY_HOSTS = 50;
const FLUSH_DELAY = 1000;
const DAY = 24 * 60 * 60 * 1000;

const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Requests of this tab that are not stored yet, by plugin, then host. */
const pending = new Map<string, Map<string, { time: number; outcome: Outcome }[]>>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function recordRequest(id: string, url: URL, outcome: Outcome, time = Date.now()): void {
  const hosts = pending.get(id) ?? new Map<string, { time: number; outcome: Outcome }[]>();
  pending.set(id, hosts);
  const list = hosts.get(url.host) ?? [];
  hosts.set(url.host, list);
  list.push({ time, outcome });
  // Many requests in a moment become one write, which other tabs then see together.
  timer ??= setTimeout(() => void flushActivity().catch(console.error), FLUSH_DELAY);
}

/** Stores what was recorded, under the same lock that uninstall takes for this key. */
export async function flushActivity(now = Date.now()): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  const batch = [...pending];
  pending.clear();
  for (const [id, hosts] of batch) {
    const key = KEYS.pluginNetwork(id);
    await navigator.locks.request(`atria:${key}`, async () => {
      // A plugin removed meanwhile must not get its record back.
      if (!(await listInstalled()).some((plugin) => plugin.id === id)) return;
      const activity = asActivity(await read(key));
      for (const [host, requests] of hosts) {
        const entry = activity[host] ?? { last: 0, days: {} };
        activity[host] = entry;
        for (const { time, outcome } of requests) {
          const day = (entry.days[dayOf(time)] ??= { sent: 0, refused: 0 });
          day[outcome] += 1;
          entry.last = Math.max(entry.last, time);
        }
      }
      await write(key, prune(activity, now));
    });
  }
}

/** Drops days older than the window and, past the host limit, the hosts least recently used. */
export function prune(activity: NetworkActivity, now = Date.now()): NetworkActivity {
  const oldest = dayOf(now - (ACTIVITY_DAYS - 1) * DAY);
  const kept = Object.entries(activity)
    .map(([host, entry]) => {
      const days = Object.fromEntries(Object.entries(entry.days).filter(([day]) => day >= oldest));
      return [host, { last: entry.last, days }] as const;
    })
    .filter(([, entry]) => Object.keys(entry.days).length > 0)
    .sort(([, a], [, b]) => b.last - a.last)
    .slice(0, ACTIVITY_HOSTS);
  return Object.fromEntries(kept);
}

/** Stored activity, checked, because it is read back from storage that anything may have changed. */
export function asActivity(value: unknown): NetworkActivity {
  if (!value || typeof value !== 'object') return {};
  const result: NetworkActivity = {};
  for (const [host, entry] of Object.entries(value)) {
    const { last, days } = (entry ?? {}) as Partial<HostActivity>;
    if (typeof last !== 'number' || !days || typeof days !== 'object') continue;
    const checked: HostActivity['days'] = {};
    for (const [day, counts] of Object.entries(days)) {
      const { sent, refused } = (counts ?? {}) as { sent?: unknown; refused?: unknown };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      checked[day] = { sent: count(sent), refused: count(refused) };
    }
    result[host] = { last, days: checked };
  }
  return result;
}

const count = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;

export interface HostSummary {
  host: string;
  sent: number;
  refused: number;
  last: number;
}

/** One line per host for the last seven days, the most recent first. */
export async function readActivity(id: string, now = Date.now()): Promise<HostSummary[]> {
  return summarize(asActivity(await read(KEYS.pluginNetwork(id))), now);
}

export function summarize(activity: NetworkActivity, now = Date.now()): HostSummary[] {
  return Object.entries(prune(activity, now)).map(([host, { last, days }]) => {
    const totals = Object.values(days);
    return {
      host,
      last,
      sent: totals.reduce((sum, day) => sum + day.sent, 0),
      refused: totals.reduce((sum, day) => sum + day.refused, 0),
    };
  });
}
