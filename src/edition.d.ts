/**
 * True in the builds for the Chrome Web Store and addons.mozilla.org. Their rules do not allow code
 * from outside the package, or a search box that ignores the browser's search engine. So this
 * edition runs only the included plugins and always searches with the browser's default engine.
 *
 * The build replaces `globalThis.STORE_EDITION` with a constant, which also removes the unused code.
 */
declare var STORE_EDITION: boolean | undefined;
