# Translating Atria

You only need to edit text files. English is the original, and a text that is not translated yet
appears in English, so an incomplete translation is welcome.

## Add a language

1. Copy `src/locales/en.json` to a file named after the
   [language tag](https://www.w3.org/International/questions/qa-choosing-language-tags): `de.json`, or
   `pt-BR.json` if the region matters.
2. Translate the values. Keep the keys, `%s` and everything in braces, such as `{name}`, but move them
   to where your language needs them. Leave out lines you are not sure about.
3. Add the language to `src/locales/index.ts`:

   ```ts
   import de from './de.json' with { type: 'json' };

   export const LOCALES = { en, de, fa };
   ```

   For a tag with a hyphen, write `'pt-BR': ptBR`.

4. Run `npm ci` once, then `npm run check`. It reports wrong keys and placeholders, and lists what is
   still missing.
5. Run `npm run dev`, load `dist/chromium` as an unpacked extension, and choose your language under
   **Settings**, **Appearance**. Look for texts that are cut off.

The language names itself, and Arabic, Hebrew, Persian, Urdu and other right-to-left languages turn the
interface around without further work.

## The included plugins

Each one has its own translations, because a plugin cannot use Atria's:

- `plugins/*/plugin.json`: the name, the description and the settings, under `locales`.
- `plugins/bookmarks/main.js` and `plugins/quick-notes/main.js`: the few texts in `TEXTS` at the top.

## Style

- Write the way people speak: short, friendly and without technical words.
- Use the words your language's version of Firefox or Chrome uses for "tab", "bookmark" and "settings".
- Use the same word for the same thing everywhere.

## Fonts

Atria brings letters for Western European languages and for Arabic script. Others use a font of your
system. If that looks wrong, say so in the pull request: the fonts are in `src/ui/font.css`.

## Not translated

Messages for plugin authors, such as a mistake in `plugin.json`, stay in English so that they can be
searched for.
