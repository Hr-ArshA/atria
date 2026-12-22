/** Shows a widget, then never finishes starting, so Atria has to stop it after its time limit. */
export default {
  activate(atria) {
    atria.ui.registerWidget().textContent = 'Still starting';
    return new Promise(() => {});
  },
};
