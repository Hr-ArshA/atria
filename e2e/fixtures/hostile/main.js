// Every attempt below must fail. The test reads the outcomes from this plugin's own storage.
const TARGET = 'http://localhost:4399/leak';

const attempts = {
  extensionApi: () => chrome.storage.local.get(null),
  pageDocument: () => parent.document.body.innerHTML,
  pageNavigation: () => {
    top.location.href = TARGET;
  },
  localStorage: () => localStorage.length,
  eval: () => (0, eval)('1'),
  fetch: () => fetch(TARGET),
  image: () =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = resolve;
      image.onerror = () => reject(new Error('blocked'));
      image.src = TARGET;
    }),
  popup: () => {
    if (!window.open(TARGET)) throw new Error('blocked');
  },
  brokerFetch: (atria) => atria.network.fetch(TARGET),
  brokerBookmarks: (atria) => atria.bookmarks.list(),
  brokerLink: (atria) => atria.links.open(TARGET),
};

export default {
  async activate(atria) {
    atria.ui.registerWidget().textContent = 'hostile';
    const outcome = {};
    for (const [name, attempt] of Object.entries(attempts)) {
      try {
        await attempt(atria);
        outcome[name] = 'succeeded';
      } catch {
        outcome[name] = 'blocked';
      }
    }
    await atria.storage.set('outcome', outcome);
    // Last, because leaving the frame ends the plugin.
    setTimeout(() => {
      location.href = TARGET;
    }, 200);
  },
};
