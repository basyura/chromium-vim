SiteKeys.register(function (location) {
  if (location.pathname.indexOf('/', 1) === -1) return {};

  var isPlayer = location.pathname.startsWith('/player/');

  function clickSlide(label) {
    var player = document;
    if (!isPlayer) {
      var iframe = document.querySelector('iframe.speakerdeck-iframe');
      player = iframe && iframe.contentDocument;
    }
    if (!player) return false;

    var button = player.querySelector('button[aria-label="' + label + '"]');
    if (
      !button ||
      button.disabled ||
      button.getAttribute('aria-disabled') === 'true'
    ) {
      return false;
    }

    button.click();
    return true;
  }

  return {
    h: function () {
      return clickSlide('Previous slide');
    },
    l: function () {
      return clickSlide('Next slide');
    },
  };
});
