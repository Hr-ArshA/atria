import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import {
  BACKUP_LIMIT,
  BackupError,
  createBackup,
  parseBackup,
  restoreBackup,
  type Backup,
} from '../../backup.ts';
import { readBundled } from '../../plugins/sources.ts';
import { Section } from './fields.tsx';

const listNames = (names: string[]) => new Intl.ListFormat('en').format(names);

export function BackupTab() {
  const [backup, setBackup] = useState<Backup | null>(null);
  const [restored, setRestored] = useState<Backup | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      if (!(cause instanceof BackupError)) console.error(cause);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    const url = URL.createObjectURL(await createBackup());
    const link = document.createElement('a');
    link.href = url;
    link.download = `atria-backup-${new Date().toLocaleDateString('sv')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const open = async (file: File) => {
    setRestored(null);
    if (file.size > BACKUP_LIMIT) throw new BackupError('This file is too large for a backup.');
    setBackup(parseBackup(await file.text(), await readBundled()));
  };

  const problem = error && (
    <p class="error" role="alert">
      {error}
    </p>
  );

  if (backup) {
    return (
      <BackupReview
        backup={backup}
        busy={busy}
        onRestore={() =>
          run(async () => {
            await restoreBackup(backup);
            setRestored(backup);
            setBackup(null);
          })
        }
        onCancel={() => {
          setError('');
          setBackup(null);
        }}
      >
        {problem}
      </BackupReview>
    );
  }

  return (
    <>
      <Section title="Save a backup">
        <p>
          One file with your settings, background image, plugins and everything they saved. It is
          not encrypted, so keep it somewhere private.
        </p>
        <button type="button" class="button" disabled={busy} onClick={() => run(download)}>
          Download backup
        </button>
      </Section>
      <Section title="Restore a backup">
        <p>You can check what is in the file before anything changes.</p>
        <label class="button">
          Choose a backup file
          <input
            type="file"
            accept=".json,application/json"
            class="visually-hidden"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void run(() => open(file));
            }}
          />
        </label>
        {problem}
        {restored && <RestoreResult backup={restored} />}
      </Section>
    </>
  );
}

function BackupReview(props: {
  backup: Backup;
  busy: boolean;
  onRestore: () => void;
  onCancel: () => void;
  children: ComponentChildren;
}) {
  const { backup, busy } = props;
  const names = backup.plugins.map(({ manifest }) => manifest.name);
  const unchecked = backup.plugins.filter(({ code }) => code !== null);
  return (
    <Section title="Restore this backup?">
      {backup.created && (
        <p>Saved on {backup.created.toLocaleDateString('en', { dateStyle: 'long' })}.</p>
      )}
      <ul class="permissions">
        <li>Settings</li>
        {backup.image && <li>Background image</li>}
        {names.length > 0 && <li>{listNames(names)}, with their options and data</li>}
      </ul>
      {unchecked.length > 0 && (
        <p class="hint">
          Atria has not checked {listNames(unchecked.map(({ manifest }) => manifest.name))}. Only
          restore a backup that you made yourself.
        </p>
      )}
      <Skipped names={backup.skipped} />
      <p>
        <strong>This replaces your current settings, background image and plugins,</strong>{' '}
        including everything the plugins saved.
      </p>
      {props.children}
      <div class="actions">
        <button
          type="button"
          class="button button-danger"
          disabled={busy}
          onClick={props.onRestore}
        >
          {busy ? 'Restoring' : 'Replace everything'}
        </button>
        <button type="button" class="text-button" disabled={busy} onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </Section>
  );
}

function RestoreResult({ backup }: { backup: Backup }) {
  const waiting = backup.plugins
    .filter(({ enabled, manifest }) => enabled && manifest.permissions.length)
    .map(({ manifest }) => manifest.name);
  return (
    <div role="status">
      <p>Your backup is restored.</p>
      {waiting.length > 0 && (
        <p>
          Open Plugins to allow what {listNames(waiting)} asked for. Until then it does not run.
        </p>
      )}
    </div>
  );
}

function Skipped({ names }: { names: string[] }) {
  if (!names.length) return null;
  return <p class="hint">Not available in this edition of Atria: {listNames(names)}.</p>;
}
