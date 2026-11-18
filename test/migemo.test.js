const fs = require('fs');
const path = require('path');
const read = (file) =>
  fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const utils = read('content_scripts/utils.js');
const vendor = read('content_scripts/vendor/jsmigemo.min.js');
const bytes = fs.readFileSync(
  path.join(__dirname, '../content_scripts/vendor/migemo-compact-dict')
);
const dictionary = bytes.buffer.slice(
  bytes.byteOffset,
  bytes.byteOffset + bytes.byteLength
);
const flush = async () => {
  // Finish the nested runtime-message and dictionary-initialization promises.
  for (let i = 0; i < 15; i++) await Promise.resolve();
};

function background(fetchOverride) {
  const api = {
    runtime: { getURL: (file) => 'chrome-extension://test/' + file },
    history: { search: jest.fn() },
    storage: { local: { get: jest.fn(() => []), set: jest.fn() } },
    tabs: { query: jest.fn() },
  };
  const fetch =
    fetchOverride ||
    jest.fn(async () => ({
      ok: true,
      arrayBuffer: async () => dictionary.slice(0),
    }));
  const source = [
    utils,
    vendor,
    read('background_scripts/migemo.js'),
    read('background_scripts/history.js'),
    read('background_scripts/actions.js'),
    'return { MigemoSearch, History, Actions, searchArray, jsmigemo };',
  ].join('\n');
  const result = new Function('chrome', 'fetch', 'settings', source)(
    api,
    fetch,
    {
      defaultnewtabpage: false,
    }
  );
  return { ...result, api, fetch };
}

function foreground(bg) {
  const settings = { searchlimit: 25 };
  const runtime = jest.fn((action, args, callback) => {
    if (typeof args === 'function') {
      callback = args;
      args = {};
    }
    return bg.Actions(
      { action, ...args },
      { tab: { id: 1, windowId: 1 } },
      callback
    );
  });
  const status = { setMessage: jest.fn() };
  const source = [
    'var Marks, CommandExecuter;',
    utils,
    read('content_scripts/command.js'),
    read('content_scripts/bookmarks.js'),
    read('content_scripts/command_execute.js'),
    'settings = config; return { Command, Marks, CommandExecuter };',
  ].join('\n');
  const result = new Function(
    'chrome',
    'RUNTIME',
    'Status',
    'Search',
    'PORT',
    'window',
    'config',
    source
  )(bg.api, runtime, status, {}, jest.fn(), {}, settings);
  result.Command.input = { value: '' };
  result.Command.active = true;
  result.Command.bar = { style: { display: '' } };
  result.Command.updateCompletions = jest.fn();
  result.Command.hideData = jest.fn(() => {
    result.Command.completions = {};
  });
  const complete = (name, value) => {
    result.Command.completionId++;
    result.Command.input.value = name + ' ' + value;
    return result.CommandExecuter.completers[name](value);
  };
  return { ...result, complete, settings, runtime, status };
}

describe('background Migemo dictionary', () => {
  let bg;
  beforeEach(() => {
    bg = background();
  });

  test('loads one dictionary for concurrent requests and caches each term', async () => {
    const query = jest.spyOn(bg.jsmigemo.Migemo.prototype, 'query');
    const [first, second] = await Promise.all([
      bg.MigemoSearch.patterns('nihon kensaku'),
      bg.MigemoSearch.patterns('nihon'),
    ]);
    expect(new RegExp(first.patterns[0]).test('日本語')).toBe(true);
    expect(new RegExp(first.patterns[1]).test('検索')).toBe(true);
    expect(second.patterns[0]).toBe(first.patterns[0]);
    await bg.MigemoSearch.patterns('toukyou');
    expect(bg.fetch).toHaveBeenCalledTimes(1);
    expect(bg.fetch).toHaveBeenCalledWith(
      'chrome-extension://test/content_scripts/vendor/migemo-compact-dict'
    );
    expect(query).toHaveBeenCalledTimes(3);
  });

  test('preserves literal matching, AND terms, separators, order and limit', async () => {
    const response = await bg.MigemoSearch.patterns('nihon/kensaku');
    const patterns = response.patterns.map((p) => new RegExp(p, 'i'));
    expect(
      bg.searchArray({
        array: [
          '日本語の検索',
          'NIHONGO https://example/kensaku',
          '日本語',
          '検索',
        ],
        search: 'nihon/kensaku',
        patterns,
        limit: 1,
      })
    ).toEqual(['日本語の検索']);
    expect(
      bg.searchArray({
        array: ['NIHONGO https://example/kensaku'],
        search: 'nihon/kensaku',
        patterns,
      })
    ).toEqual(['NIHONGO https://example/kensaku']);
    const symbols = await bg.MigemoSearch.patterns('a[');
    expect(
      bg.searchArray({
        array: ['a[', 'ax'],
        search: 'a[',
        patterns: symbols.patterns.map((p) => new RegExp(p, 'i')),
      })
    ).toEqual(['a[']);
  });

  test('bounds the term cache and regenerates an evicted term', async () => {
    const query = jest.spyOn(bg.jsmigemo.Migemo.prototype, 'query');
    await bg.MigemoSearch.patterns('nihon');
    for (let i = 0; i < 128; i++) {
      await bg.MigemoSearch.patterns('term' + i);
    }
    await bg.MigemoSearch.patterns('nihon');
    expect(query.mock.calls.filter(([term]) => term === 'nihon')).toHaveLength(
      2
    );
  });

  test.each(['missing', 'invalid', 'http'])(
    'falls back without repeatedly retrying a %s dictionary',
    async (kind) => {
      const fetch =
        kind === 'missing'
          ? jest.fn().mockRejectedValue(new Error('File not found'))
          : jest.fn().mockResolvedValue({
              ok: kind !== 'http',
              status: 404,
              arrayBuffer: async () => new ArrayBuffer(2),
            });
      bg = background(fetch);
      expect((await bg.MigemoSearch.patterns('nihon')).error).toContain(
        'Migemo dictionary'
      );
      await bg.MigemoSearch.patterns('kensaku');
      expect(bg.fetch).toHaveBeenCalledTimes(1);
    }
  );

  test('reloads its dictionary after the service worker restarts', async () => {
    await bg.MigemoSearch.patterns('nihon');
    const restarted = background();
    const response = await restarted.MigemoSearch.patterns('nihon');
    expect(new RegExp(response.patterns[0]).test('日本語')).toBe(true);
    expect(restarted.fetch).toHaveBeenCalledTimes(1);
  });
});

describe('commandbar Migemo integration', () => {
  let bg, fg;
  beforeEach(() => {
    bg = background();
    fg = foreground(bg);
    fg.Marks.parse([
      { title: '日本語の検索', url: 'https://example.com/jp' },
      { title: 'nihon manual', url: 'https://example.com/en' },
      { title: '東京', url: 'https://example.com/toukyou' },
    ]);
  });

  test('shows literal bookmarks immediately, then adds Migemo matches', async () => {
    fg.complete('bookmarks', 'nihon');
    expect(fg.Command.completions.bookmarks.map((item) => item[0])).toEqual([
      'nihon manual',
    ]);
    await flush();
    expect(fg.Command.completions.bookmarks.map((item) => item[0])).toEqual([
      '日本語の検索',
      'nihon manual',
    ]);
    fg.complete('bookmarks', 'nihon kensaku');
    await flush();
    expect(fg.Command.completions.bookmarks.map((item) => item[0])).toEqual([
      '日本語の検索',
    ]);
    expect(bg.fetch).toHaveBeenCalledTimes(1);
  });

  test('preserves direct Japanese input, empty input and no matches', async () => {
    fg.complete('bookmarks', '日本語');
    await flush();
    expect(fg.Command.completions.bookmarks).toHaveLength(1);
    fg.complete('bookmarks', '');
    expect(fg.Command.completions.bookmarks).toHaveLength(3);
    fg.complete('bookmarks', 'zzzzzz');
    await flush();
    expect(fg.Command.completions.bookmarks).toEqual([]);
  });

  test('does not apply an old response after the input changes', async () => {
    fg.complete('bookmarks', 'nihon');
    fg.complete('bookmarks', 'toukyou');
    await flush();
    expect(fg.Command.completions.bookmarks.map((item) => item[0])).toEqual([
      '東京',
    ]);
  });

  test.each(['close', 'command'])(
    'discards pending expansion after %s',
    async (reason) => {
      fg.complete('bookmarks', 'nihon');
      if (reason === 'close') fg.Command.hide();
      if (reason === 'command') {
        fg.Command.completionId++;
        fg.Command.input.value = 'history toukyou';
      }
      const updates = fg.Command.updateCompletions.mock.calls.length;
      await flush();
      expect(fg.Command.updateCompletions).toHaveBeenCalledTimes(updates);
    }
  );

  test('keeps literal matching when the dictionary cannot be read', async () => {
    bg = background(jest.fn().mockRejectedValue(new Error('File not found')));
    fg = foreground(bg);
    fg.Marks.parse([{ title: 'nihon manual', url: 'https://example.com/en' }]);
    fg.complete('bookmarks', 'nihon');
    await flush();
    expect(fg.Command.completions.bookmarks).toHaveLength(1);
    expect(fg.status.setMessage).toHaveBeenCalledTimes(1);
    fg.complete('bookmarks', 'nihon');
    await flush();
    expect(fg.status.setMessage).toHaveBeenCalledTimes(1);
    expect(bg.fetch).toHaveBeenCalledTimes(1);
  });

  test('expands buffer titles and preserves numeric selection', async () => {
    bg.api.tabs.query.mockImplementation((query, callback) =>
      callback([
        {
          id: 7,
          title: '日本語の検索',
          url: 'https://example.com/jp',
          windowId: 1,
        },
        {
          id: 8,
          title: '東京',
          url: 'https://example.com/toukyou',
          windowId: 1,
        },
      ])
    );
    fg.complete('buffer', 'nihon');
    await flush();
    expect(fg.Command.completions.buffers.map((item) => item[2])).toEqual([7]);
    fg.complete('buffer', '2');
    await flush();
    expect(fg.Command.completions.buffers.map((item) => item[2])).toEqual([8]);
  });

  test('discards delayed buffer retrieval after switching commands', async () => {
    let finish;
    bg.api.tabs.query.mockImplementation((query, callback) => {
      finish = callback;
    });
    fg.complete('buffer', 'nihon');
    fg.complete('bookmarks', 'toukyou');
    await flush();
    finish([
      { id: 7, title: '日本語', url: 'https://example.com', windowId: 1 },
    ]);
    expect(fg.Command.completions.bookmarks.map((item) => item[0])).toEqual([
      '東京',
    ]);
  });

  test('filters history in the background without transferring patterns', async () => {
    bg.History.historyStore = [
      { title: '日本語の検索', url: 'https://example.com/jp' },
      { title: 'nihon manual', url: 'https://example.com/en' },
      { title: '東京', url: 'https://example.com/toukyou' },
    ];
    fg.complete('history', 'nihon');
    expect(fg.Command.completions.history).toHaveLength(1);
    await flush();
    expect(fg.Command.completions.history.map((item) => item[0])).toEqual([
      '日本語の検索',
      'nihon manual',
    ]);
    expect(
      fg.runtime.mock.calls.every((call) => call[0] === 'searchHistory')
    ).toBe(true);
  });

  test('ignores reversed history replies and stale history replies', () => {
    const pending = [];
    fg.runtime.mockImplementation((action, args, callback) =>
      pending.push(callback)
    );
    fg.complete('history', 'nihon');
    pending[1]({ migemo: true, history: [{ title: '日本語', url: 'jp' }] });
    pending[0]({ history: [] });
    expect(fg.Command.completions.history[0][0]).toBe('日本語');
    fg.complete('bookmarks', 'toukyou');
    pending[1]({ migemo: true, history: [{ title: '日本語', url: 'jp' }] });
    expect(fg.Command.completions.history).toBeUndefined();
  });
});
