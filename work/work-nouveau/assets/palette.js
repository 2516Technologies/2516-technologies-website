/* Preview-only palette switcher. Shareable with #palette-<id> on any page link. Removed in the launch build. */
(function () {
  var PALETTES = [{"id": "navy-gold", "name": "Navy & Gold"}, {"id": "deep-navy", "name": "Deep Navy & Gold"}];
  var KEY = 'wn-palette';
  function pick() {
    var m = location.hash.match(/^#palette-([a-z-]+)$/);
    if (m && PALETTES.some(function (p) { return p.id === m[1]; })) return m[1];
    try { var s = localStorage.getItem(KEY); if (s) return s; } catch (e) {}
    return PALETTES[0].id;
  }
  function apply(id) {
    document.documentElement.setAttribute('data-palette', id);
    try { localStorage.setItem(KEY, id); } catch (e) {}
    document.querySelectorAll('.palbar button[data-id]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-id') === id ? 'true' : 'false');
    });
  }
  apply(pick());
  window.addEventListener('hashchange', function () { apply(pick()); });
  document.addEventListener('DOMContentLoaded', function () {
    var bar = document.createElement('div');
    bar.className = 'palbar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Preview a color palette');
    bar.innerHTML = '<span>Palette</span>' + PALETTES.map(function (p) {
      return '<button type="button" data-id="' + p.id + '" aria-pressed="false">' + p.name + '</button>';
    }).join('');
    document.body.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-id]');
      if (b) apply(b.getAttribute('data-id'));
    });
    document.querySelectorAll('[data-set-palette]').forEach(function (b) {
      b.addEventListener('click', function () { apply(b.getAttribute('data-set-palette')); window.scrollTo(0, 0); });
    });
    apply(pick());
  });
})();
