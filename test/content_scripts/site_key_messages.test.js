const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(
  path.join(__dirname, '../../content_scripts/messenger.js'),
  'utf8'
);

describe('site key navigation messages', () => {
  let receive;
  let keys;

  function connect(siteKeys) {
    const port = {
      onDisconnect: { addListener: jest.fn() },
      onMessage: {
        addListener: (callback) => {
          receive = callback;
        },
      },
      postMessage: jest.fn(),
    };
    const api = {
      runtime: {
        connect: () => port,
        sendMessage: jest.fn(),
        onMessage: { addListener: jest.fn() },
      },
      storage: { local: { set: () => Promise.resolve() } },
    };
    new Function(
      'chrome',
      'SiteKeys',
      'setInterval',
      'var RUNTIME, PORT, ECHO;\n' + source
    )(api, siteKeys, jest.fn());
  }

  beforeEach(() => {
    jest
      .spyOn(document, 'URL', 'get')
      .mockReturnValue('https://speakerdeck.com/player/current');
    keys = { refresh: jest.fn() };
    connect(keys);
  });

  afterEach(() => jest.restoreAllMocks());

  test('refreshes current bindings after connecting', () => {
    receive({ type: 'hello' });
    expect(keys.refresh).toHaveBeenCalledTimes(1);
  });

  test('refreshes bindings for the current URL', () => {
    receive({
      type: 'updateSiteKeys',
      url: 'https://speakerdeck.com/player/current',
    });
    expect(keys.refresh).toHaveBeenCalledTimes(1);
  });

  test.each(['https://speakerdeck.com/player/old', undefined, 1])(
    'ignores stale or invalid URLs: %s',
    (url) => {
      receive({ type: 'updateSiteKeys', url });
      expect(keys.refresh).not.toHaveBeenCalled();
    }
  );

  test('keeps extension pages working without site keys', () => {
    connect(undefined);
    expect(() => receive({ type: 'hello' })).not.toThrow();
    expect(() =>
      receive({ type: 'updateSiteKeys', url: document.URL })
    ).not.toThrow();
  });
});
