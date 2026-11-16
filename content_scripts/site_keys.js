if (typeof SiteKeys !== 'undefined') {
  window.removeEventListener('pageshow', SiteKeys.refresh);
}

var SiteKeys = {
  handlers: Object.create(null),
  initializers: [],

  register: function (initialize) {
    if (!this.initializers.length) {
      window.addEventListener('pageshow', this.refresh);
    }
    this.initializers.push(initialize);
    this.refresh();
  },

  refresh: function () {
    SiteKeys.handlers = Object.create(null);
    SiteKeys.initializers.forEach(function (initialize) {
      Object.assign(SiteKeys.handlers, initialize(location));
    });
  },

  handle: function (key, event) {
    var handler = this.handlers[key];
    if (!handler) return false;

    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return false;
    }

    var target = event.target;
    if (
      target instanceof Element &&
      (target.isContentEditable ||
        target.closest('input, textarea, select, [contenteditable]'))
    ) {
      return false;
    }

    return handler();
  },
};
