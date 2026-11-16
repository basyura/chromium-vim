const fs = require('fs');
const path = require('path');

const manifest = require('../../manifest.json');
const read = (file) =>
  fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const getFiles = new Function(
  'chrome',
  read('content_scripts/utils.js') +
    '\n' +
    read('background_scripts/update.js') +
    '\nreturn Updates.getFiles;'
)({ runtime: { onInstalled: { addListener() {} } } });

describe('built-in site keys', () => {
  let handler;
  let env;

  function navigate(url) {
    const parsed = new URL(url);
    jest.spyOn(document, 'URL', 'get').mockReturnValue(url);
    window.location.href = url;
    window.location.pathname = parsed.pathname;
    if (handler) handler.refresh();
  }

  function loadPage(url, definitions = manifest.content_scripts) {
    if (handler) handler.dispose();
    handler = null;
    navigate(url);
    const siteFiles = getFiles(definitions, { url, frameId: 0 }).js.filter(
      (file) => file.startsWith('content_scripts/sites/')
    );
    const source = [
      'content_scripts/utils.js',
      'content_scripts/dom.js',
      'content_scripts/site_keys.js',
      ...siteFiles,
      'content_scripts/keys.js',
    ]
      .map(read)
      .join('\n');
    const addListener = window.addEventListener.bind(window);
    const listener = jest
      .spyOn(window, 'addEventListener')
      .mockImplementation((type, callback, options) => {
        if (type === 'keydown' || type === 'keyup') return;
        addListener(type, callback, options);
      });
    handler = new Function(
      'env',
      `var Mappings = env.Mappings, Hints = env.Hints, Cursor = env.Cursor,
        Command = env.Command, Visual = env.Visual;
       ${source}
       settings = {};
       var refresh = SiteKeys.refresh;
       return {
         down: KeyHandler.down,
         refresh: refresh,
         dispose: function () { window.removeEventListener('pageshow', refresh); },
         setMode: function (insert, command) {
           insertMode = insert;
           commandMode = command;
         },
         withoutSites: function () { SiteKeys = undefined; },
         disableURLMatching: function () {
           matchLocation = function () { throw new Error('unexpected URL matching'); };
         }
       };`
    )(env);
    listener.mockRestore();
    return siteFiles;
  }

  function addButtons(root = document) {
    root.body.innerHTML =
      '<button aria-label="Previous slide">Previous</button>' +
      '<button aria-label="Next slide">Next</button>';
    return Array.from(root.querySelectorAll('button')).map((button) =>
      jest.spyOn(button, 'click')
    );
  }

  function press(key, options = {}) {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    });
    Object.defineProperty(event, 'target', {
      value: options.target || document.body,
    });
    jest.spyOn(event, 'stopImmediatePropagation');
    if (options.defaultPrevented) event.preventDefault();
    handler.down(key, event);
    return event;
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    handler = null;
    env = {
      Mappings: {
        queue: '',
        repeats: '',
        actions: {},
        convertToAction: jest.fn(() => false),
      },
      Hints: { active: false, keyDelay: false },
      Cursor: {},
      Command: { commandBarFocused: () => false },
      Visual: { action: jest.fn() },
    };
    loadPage('https://speakerdeck.com/player/example');
  });

  afterEach(() => {
    handler.dispose();
    jest.restoreAllMocks();
  });

  test.each([
    ['h', 0],
    ['l', 1],
  ])('clicks the player button for %s and consumes the key', (key, index) => {
    const clicks = addButtons();
    const event = press(key);
    expect(clicks[index]).toHaveBeenCalledTimes(1);
    expect(clicks[1 - index]).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
    expect(event.stopImmediatePropagation).toHaveBeenCalledTimes(1);
    expect(env.Mappings.convertToAction).not.toHaveBeenCalled();
  });

  test('uses the embedded player on a presentation page', () => {
    navigate('https://speakerdeck.com/author/presentation');
    const pageClicks = addButtons();
    const iframe = document.createElement('iframe');
    iframe.className = 'speakerdeck-iframe';
    document.body.appendChild(iframe);
    const clicks = addButtons(iframe.contentDocument);
    press('h');
    press('l');
    clicks.forEach((click) => expect(click).toHaveBeenCalledTimes(1));
    pageClicks.forEach((click) => expect(click).not.toHaveBeenCalled());
  });

  test.each([
    'https://example.com/player/example',
    'http://speakerdeck.com/player/example',
    'https://speakerdeck.com.evil.example/player/example',
    'https://speakerdeck.com/author',
  ])('keeps normal mappings at %s', (url) => {
    loadPage(url);
    const clicks = addButtons();
    const event = press('l');
    clicks.forEach((click) => expect(click).not.toHaveBeenCalled());
    expect(env.Mappings.convertToAction).toHaveBeenCalledWith('l');
    expect(event.defaultPrevented).toBe(false);
  });

  test.each([
    { altKey: true },
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { isComposing: true },
    { defaultPrevented: true },
  ])('ignores modified or already handled events: %p', (options) => {
    const clicks = addButtons();
    press('l', options);
    clicks.forEach((click) => expect(click).not.toHaveBeenCalled());
  });

  test.each(['input', 'textarea', 'select'])(
    'does not override typing or controls inside %s',
    (tag) => {
      const clicks = addButtons();
      const target = document.createElement(tag);
      document.body.appendChild(target);
      press('l', { target });
      clicks.forEach((click) => expect(click).not.toHaveBeenCalled());
    }
  );

  test('does not override a descendant of an editable element', () => {
    const clicks = addButtons();
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    editable.setAttribute('contenteditable', 'true');
    const target = document.createElement('span');
    editable.appendChild(target);
    document.body.appendChild(editable);
    press('l', { target });
    clicks.forEach((click) => expect(click).not.toHaveBeenCalled());
  });

  test.each(['input', 'textarea', 'select'])('respects focused %s', (tag) => {
    const clicks = addButtons();
    const input = document.createElement(tag);
    document.body.appendChild(input);
    input.focus();
    press('l', { target: input });
    clicks.forEach((click) => expect(click).not.toHaveBeenCalled());
    expect(env.Mappings.convertToAction).not.toHaveBeenCalled();
  });

  test.each([
    'insert',
    'command',
    'hints',
    'visual',
    'caret',
    'queue',
    'repeats',
    'pass',
  ])('preserves %s mode or pending mappings', (mode) => {
    const clicks = addButtons();
    handler.setMode(mode === 'insert', mode === 'command');
    if (mode === 'hints') env.Hints.active = true;
    if (mode === 'visual') env.Visual.visualModeActive = true;
    if (mode === 'caret') env.Visual.caretModeActive = true;
    if (mode === 'queue') env.Mappings.queue = 'g';
    if (mode === 'repeats') env.Mappings.repeats = '2';
    if (mode === 'pass') env.Mappings.keyPassesLeft = 1;
    press('l');
    clicks.forEach((click) => expect(click).not.toHaveBeenCalled());
    if (mode === 'queue' || mode === 'repeats') {
      expect(env.Mappings.convertToAction).toHaveBeenCalledWith('l');
    }
  });

  test('falls back until the buttons have loaded', () => {
    expect(press('l').defaultPrevented).toBe(false);
    expect(env.Mappings.convertToAction).toHaveBeenCalledWith('l');
    const clicks = addButtons();
    expect(press('l').defaultPrevented).toBe(true);
    expect(clicks[1]).toHaveBeenCalledTimes(1);
  });

  test.each(['missing', 'inaccessible'])(
    'falls back with a %s iframe',
    (state) => {
      navigate('https://speakerdeck.com/author/presentation');
      if (state === 'inaccessible') {
        const iframe = document.createElement('iframe');
        iframe.className = 'speakerdeck-iframe';
        document.body.appendChild(iframe);
        Object.defineProperty(iframe, 'contentDocument', { value: null });
      }
      expect(press('l').defaultPrevented).toBe(false);
      expect(env.Mappings.convertToAction).toHaveBeenCalledWith('l');
    }
  );

  test.each(['disabled', 'aria-disabled'])(
    'does not consume keys for a %s button',
    (attribute) => {
      const clicks = addButtons();
      document
        .querySelector('button[aria-label="Next slide"]')
        .setAttribute(attribute, 'true');
      expect(press('l').defaultPrevented).toBe(false);
      expect(clicks[1]).not.toHaveBeenCalled();
      expect(env.Mappings.convertToAction).toHaveBeenCalledWith('l');
    }
  );

  test('keeps unrelated keys on the normal path', () => {
    const clicks = addButtons();
    press('j');
    clicks.forEach((click) => expect(click).not.toHaveBeenCalled());
    expect(env.Mappings.convertToAction).toHaveBeenCalledWith('j');
  });

  test('keeps extension pages working without site handlers', () => {
    handler.withoutSites();
    press('l');
    expect(env.Mappings.convertToAction).toHaveBeenCalledWith('l');
  });

  test.each([
    ['https://example.com/page', 'j'],
    ['https://example.com/page', 'l'],
    ['https://speakerdeck.com/player/example', 'j'],
  ])('does no URL matching or DOM search at %s for %s', (url, key) => {
    loadPage(url);
    handler.disableURLMatching();
    jest.spyOn(document, 'URL', 'get').mockImplementation(() => {
      throw new Error('unexpected URL read');
    });
    const closest = jest.spyOn(Element.prototype, 'closest');
    const query = jest.spyOn(document, 'querySelector');
    const event = press(key);
    expect(closest).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(env.Mappings.convertToAction).toHaveBeenCalledWith(key);
  });

  test('uses the initialized player type without checking the URL per key', () => {
    const clicks = addButtons();
    handler.disableURLMatching();
    // The setup mock uses a plain location object, so guard its reads directly.
    const pathname = window.location.pathname;
    Object.defineProperty(window.location, 'pathname', {
      configurable: true,
      get() {
        throw new Error('unexpected pathname read');
      },
    });
    try {
      press('h');
      press('l');
      clicks.forEach((click) => expect(click).toHaveBeenCalledTimes(1));
    } finally {
      Object.defineProperty(window.location, 'pathname', {
        configurable: true,
        writable: true,
        value: pathname,
      });
    }
  });

  test('clears and restores bindings on same-document navigation', () => {
    const clicks = addButtons();
    navigate('https://speakerdeck.com/author');
    expect(press('l').defaultPrevented).toBe(false);
    expect(clicks[1]).not.toHaveBeenCalled();
    navigate('https://speakerdeck.com/player/second');
    expect(press('l').defaultPrevented).toBe(true);
    expect(clicks[1]).toHaveBeenCalledTimes(1);
  });

  test('refreshes bindings when a cached page is restored', () => {
    const clicks = addButtons();
    window.location.pathname = '/author';
    window.dispatchEvent(new Event('pageshow'));
    expect(press('l').defaultPrevented).toBe(false);
    window.location.pathname = '/player/example';
    window.dispatchEvent(new Event('pageshow'));
    expect(press('l').defaultPrevented).toBe(true);
    expect(clicks[1]).toHaveBeenCalledTimes(1);
  });

  test('loads only matching site code with 10,000 site definitions', () => {
    const definitions = manifest.content_scripts.slice();
    const extra = Array.from({ length: 9999 }, (_, index) => ({
      matches: [`https://site-${index}.example/*`],
      js: [`content_scripts/sites/site-${index}.js`],
      all_frames: true,
    }));
    definitions.splice(1, 0, ...extra);
    expect(loadPage('https://example.com/page', definitions)).toEqual([]);
    handler.disableURLMatching();
    const closest = jest.spyOn(Element.prototype, 'closest');
    for (let i = 0; i < 100; i++) {
      press('j');
      press('l');
    }
    expect(closest).not.toHaveBeenCalled();
    expect(env.Mappings.convertToAction).toHaveBeenCalledTimes(200);
    expect(
      loadPage('https://speakerdeck.com/player/example', definitions)
    ).toEqual(['content_scripts/sites/speakerdeck.js']);
    const clicks = addButtons();
    press('l');
    expect(clicks[1]).toHaveBeenCalledTimes(1);
  });
});
