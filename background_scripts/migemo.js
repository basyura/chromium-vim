var MigemoSearch = (function () {
  var engine,
    error,
    cache = new Map();

  var ready = (async function () {
    try {
      var response = await fetch(
        chrome.runtime.getURL('content_scripts/vendor/migemo-compact-dict')
      );
      if (!response.ok) {
        throw new Error('Dictionary request failed: ' + response.status);
      }
      var buffer = await response.arrayBuffer();
      var dict = new jsmigemo.CompactDictionary(buffer);
      engine = new jsmigemo.Migemo();
      engine.setDict(dict);
    } catch (cause) {
      error = 'Migemo dictionary: ' + cause.message;
      console.error(error);
    }
  })();

  var patterns = async function (search) {
    await ready;
    if (!engine) return { patterns: null, error: error };
    var terms = Utils.split(search.toLowerCase(), /[\/?:.\-\s]+/);
    return {
      patterns: terms.map(function (term) {
        if (!cache.has(term)) {
          if (cache.size >= 128) cache.delete(cache.keys().next().value);
          cache.set(term, engine.query(term));
        }
        return cache.get(term);
      }),
    };
  };

  return { patterns: patterns };
})();
