var SiteKeyNavigation = {
  refresh: function (details) {
    var port = activePorts.find(function (port) {
      var sender = port.sender;
      return (
        sender.tab &&
        sender.tab.id === details.tabId &&
        sender.frameId === details.frameId &&
        sender.documentId === details.documentId
      );
    });
    if (!port) return;

    port.postMessage({ type: 'updateSiteKeys', url: details.url });
  },
};

chrome.webNavigation.onHistoryStateUpdated.addListener(
  SiteKeyNavigation.refresh
);
chrome.webNavigation.onReferenceFragmentUpdated.addListener(
  SiteKeyNavigation.refresh
);
