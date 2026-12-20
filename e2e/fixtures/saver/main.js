/** Counts its own starts, so a test can tell whether its data came back. */
export default {
  async activate(atria) {
    const count = ((await atria.storage.get('count')) ?? 0) + 1;
    await atria.storage.set('count', count);
    atria.ui.registerWidget().textContent = `Started ${count} times`;
  },
};
