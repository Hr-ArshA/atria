/** Fails on its first start and works on every later one, to show that trying again helps. */
export default {
  async activate(atria) {
    const tries = ((await atria.storage.get('tries')) ?? 0) + 1;
    await atria.storage.set('tries', tries);
    if (tries === 1) throw new Error('Failed on its first start');
    atria.ui.registerWidget().textContent = `Started on try ${tries}`;
  },
};
