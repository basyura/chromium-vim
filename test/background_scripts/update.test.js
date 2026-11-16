const fs = require('fs');
const path = require('path');
const manifest = require('../../manifest.json');
const read = (file) =>
  fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const source =
  read('content_scripts/utils.js') +
  '\n' +
  read('background_scripts/update.js');

describe('extension update injection', () => {
  let api;
  let updates;
  let installed;

  beforeEach(() => {
    api = {
      runtime: {
        getManifest: () => manifest,
        onInstalled: {
          addListener: (callback) => {
            installed = callback;
          },
        },
      },
      tabs: { query: jest.fn((options, callback) => callback([{ id: 1 }])) },
      webNavigation: { getAllFrames: jest.fn() },
      scripting: {
        executeScript: jest.fn((options, callback) => callback()),
        insertCSS: jest.fn((options, callback) => callback()),
      },
    };
    updates = new Function('chrome', source + '\nreturn Updates;')(api);
  });

  test('selects matching files in manifest order without duplicates', () => {
    const files = updates.getFiles(manifest.content_scripts, {
      url: 'https://speakerdeck.com/author/presentation',
      frameId: 0,
    });
    expect(files.js).toEqual(
      manifest.content_scripts.flatMap((definition) => definition.js)
    );
    expect(new Set(files.js).size).toBe(files.js.length);
    expect(files.js.indexOf('content_scripts/site_keys.js')).toBeLessThan(
      files.js.indexOf('content_scripts/sites/speakerdeck.js')
    );
    expect(
      files.js.indexOf('content_scripts/sites/speakerdeck.js')
    ).toBeLessThan(files.js.indexOf('content_scripts/keys.js'));
    expect(files.css).toEqual(['content_scripts/main.css']);
  });

  test('does not select Speaker Deck code on other sites', () => {
    const files = updates.getFiles(manifest.content_scripts, {
      url: 'https://example.com/article',
      frameId: 0,
    });
    expect(files.js).not.toContain('content_scripts/sites/speakerdeck.js');
    expect(files.js).toContain('content_scripts/keys.js');
  });

  test.each([
    'chrome://extensions/',
    'about:blank',
    'https://example.com/failed',
  ])('skips restricted or failed frames: %s', (url) => {
    updates.injectFrame(
      1,
      {
        url,
        frameId: 0,
        documentId: 'doc',
        errorOccurred: url.endsWith('/failed'),
      },
      manifest.content_scripts
    );
    expect(api.scripting.executeScript).not.toHaveBeenCalled();
    expect(api.scripting.insertCSS).not.toHaveBeenCalled();
  });

  test('respects definitions limited to the top frame and optional CSS', () => {
    const definitions = [{ matches: ['<all_urls>'], js: ['root.js'] }];
    expect(
      updates.getFiles(definitions, { url: 'https://example.com/', frameId: 0 })
    ).toEqual({ js: ['root.js'], css: [] });
    expect(
      updates.getFiles(definitions, { url: 'https://example.com/', frameId: 2 })
    ).toEqual({ js: [], css: [] });
  });

  test('injects CSS before executing the ordered scripts in one call', () => {
    const frame = {
      url: 'https://speakerdeck.com/player/one',
      frameId: 2,
      documentId: 'player-document',
    };
    let finishCSS;
    api.scripting.insertCSS.mockImplementation((options, callback) => {
      finishCSS = callback;
    });
    updates.injectFrame(1, frame, manifest.content_scripts);
    expect(api.scripting.executeScript).not.toHaveBeenCalled();
    finishCSS();
    expect(api.scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(api.scripting.executeScript.mock.calls[0][0]).toEqual({
      target: { tabId: 1, documentIds: ['player-document'] },
      files: updates.getFiles(manifest.content_scripts, frame).js,
    });
  });

  test('updates each frame using its own URL and document ID', () => {
    api.webNavigation.getAllFrames.mockImplementation((options, callback) =>
      callback([
        {
          frameId: 0,
          documentId: 'parent',
          url: 'https://example.com/article',
        },
        {
          frameId: 2,
          documentId: 'player',
          url: 'https://speakerdeck.com/player/one',
        },
      ])
    );
    installed({ reason: 'update', previousVersion: manifest.version });
    expect(api.scripting.executeScript).toHaveBeenCalledTimes(2);
    const [parent, player] = api.scripting.executeScript.mock.calls.map(
      ([options]) => options
    );
    expect(parent.files).not.toContain('content_scripts/sites/speakerdeck.js');
    expect(player.files).toContain('content_scripts/sites/speakerdeck.js');
    expect(parent.target.documentIds).toEqual(['parent']);
    expect(player.target.documentIds).toEqual(['player']);
  });

  test('reports unavailable frame access without injecting scripts', () => {
    api.runtime.lastError = { message: 'Cannot access contents of the page' };
    updates.injectFrame(
      1,
      { url: 'https://example.com/', frameId: 0, documentId: 'doc' },
      manifest.content_scripts
    );
    expect(api.scripting.executeScript).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(
      'cVim: Could not update frame scripts:',
      'Cannot access contents of the page'
    );
    delete api.runtime.lastError;
  });
});
