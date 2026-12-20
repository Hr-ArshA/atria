import type { Ref } from 'preact';
import { useState } from 'preact/hooks';
import { ENGINES } from '../core/engines.ts';
import { submitSearch } from '../core/navigate.ts';
import type { Settings } from '../core/settings.ts';
import { ArrowIcon } from './icons.tsx';

interface Props {
  inputRef: Ref<HTMLInputElement>;
  /** Null until settings are loaded. The field already accepts typing. */
  search: Settings['search'] | null;
}

export function SearchBar({ inputRef, search }: Props) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const submit = async (newTab: boolean) => {
    if (!search) return;
    setError('');
    try {
      await submitSearch(text, search, newTab);
    } catch (cause) {
      console.error(cause);
      setError('The search could not be opened. Try another search engine in Settings.');
    }
  };

  const named = search && search.engine !== 'browser' && search.engine !== 'custom';
  const placeholder = named
    ? `Search ${ENGINES[search.engine].name} or enter an address`
    : 'Search or enter an address';

  return (
    <form
      class="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <input
        ref={inputRef}
        class="search-input"
        type="text"
        dir="auto"
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        autofocus
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        enterkeyhint="go"
        onInput={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey || event.altKey)) {
            event.preventDefault();
            void submit(true);
          }
          if (event.key === 'Escape') setText('');
        }}
      />
      <button type="submit" class="search-submit" aria-label="Go" disabled={!text.trim()}>
        <ArrowIcon />
      </button>
      {error && (
        <p class="search-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
