# Contributing

1. Run `npm ci`, then `npm run dev`, and load `dist/chromium` as an unpacked extension.
2. Add a test for a change in behavior: `tests` for logic, `e2e` for anything that needs a browser.
3. Run `npm run check` and `npm run test:e2e` before you open a pull request.

Before you add a feature to the core, ask whether it could be a plugin. If the plugin API cannot
support it yet, improving the API is usually the better change.

- Keep `src/core` free of imports from `src/plugins` and `src/ui`.
- Treat everything that arrives from a plugin as untrusted, and check it in `broker.ts`.
- Changes to `src/plugin-api/types.ts` must work with existing plugins. Update `docs/plugin-api.md`.
- Explain new dependencies. There is one at runtime, and that is deliberate.
