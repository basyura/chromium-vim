var Updates = {
  displayMessage: false,
  installMessage: "Welcome to cVim! Here's everything you need to know.",
  tabId: null,

  getFiles: function (definitions, frame) {
    var files = { js: [], css: [] };
    if (frame.errorOccurred || !/^(https?|file|ftp):/.test(frame.url)) {
      return files;
    }

    definitions.forEach(function (definition) {
      if (frame.frameId !== 0 && !definition.all_frames) return;
      var matches = definition.matches.some(function (pattern) {
        return pattern === '<all_urls>' || matchLocation(frame.url, pattern);
      });
      if (!matches) return;

      files.js = files.js.concat(definition.js || []);
      files.css = files.css.concat(definition.css || []);
    });
    return files;
  },

  injectFrame: function (tabId, frame, definitions) {
    var files = this.getFiles(definitions, frame);
    var target = { tabId: tabId, documentIds: [frame.documentId] };
    var checkError = function () {
      if (!chrome.runtime.lastError) return false;
      console.warn(
        'cVim: Could not update frame scripts:',
        chrome.runtime.lastError.message
      );
      return true;
    };
    var injectScripts = function () {
      if (!files.js.length) return;
      chrome.scripting.executeScript(
        { target: target, files: files.js },
        checkError
      );
    };

    if (!files.css.length) {
      injectScripts();
      return;
    }
    chrome.scripting.insertCSS(
      { target: target, files: files.css },
      function () {
        if (checkError()) return;
        injectScripts();
      }
    );
  },
};

chrome.runtime.onInstalled.addListener(function (details) {
  var currentVersion = chrome.runtime.getManifest().version;
  var previousVersion = details.previousVersion;
  if (details.reason === 'install') {
    chrome.tabs.create(
      {
        url: chrome.runtime.getURL('pages/mappings.html'),
        active: true,
      },
      function (tabInfo) {
        Updates.tabId = tabInfo.id;
        Updates.displayMessage = true;
      }
    );
  } else if (details.reason === 'update') {
    if (previousVersion !== currentVersion) {
      Options.refreshSettings(function () {
        if (settings.changelog) {
          chrome.tabs.create({
            url: chrome.runtime.getURL('pages/changelog.html'),
            active: true,
          });
        }
      });
    }
    var manifest = chrome.runtime.getManifest();
    return chrome.tabs.query({ status: 'complete' }, function (tabs) {
      tabs.forEach(function (tab) {
        chrome.webNavigation.getAllFrames({ tabId: tab.id }, function (frames) {
          if (chrome.runtime.lastError) {
            console.warn(
              'cVim: Could not inspect frames for update:',
              chrome.runtime.lastError.message
            );
            return;
          }
          frames.forEach(function (frame) {
            Updates.injectFrame(tab.id, frame, manifest.content_scripts);
          });
        });
      });
    });
  }
});
