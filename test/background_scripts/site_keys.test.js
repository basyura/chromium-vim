const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(
  path.join(__dirname, '../../background_scripts/site_keys.js'),
  'utf8'
);

describe('site key navigation notifications', () => {
  let refresh;
  let ports;
  let navigation;

  beforeEach(() => {
    const makePort = (tabId, frameId, documentId) => ({
      sender: { tab: { id: tabId }, frameId, documentId },
      postMessage: jest.fn(),
    });
    ports = [
      { sender: {}, postMessage: jest.fn() },
      makePort(1, 0, 'parent'),
      makePort(1, 2, 'child-old'),
      makePort(1, 2, 'child-current'),
      makePort(2, 2, 'other-tab'),
    ];
    navigation = {
      onHistoryStateUpdated: { addListener: jest.fn() },
      onReferenceFragmentUpdated: { addListener: jest.fn() },
    };
    refresh = new Function(
      'chrome',
      'activePorts',
      source + '\nreturn SiteKeyNavigation.refresh;'
    )({ webNavigation: navigation }, ports);
  });

  test('handles history and fragment changes', () => {
    expect(navigation.onHistoryStateUpdated.addListener).toHaveBeenCalledWith(
      refresh
    );
    expect(
      navigation.onReferenceFragmentUpdated.addListener
    ).toHaveBeenCalledWith(refresh);
  });

  test('notifies only the matching document and frame', () => {
    refresh({
      tabId: 1,
      frameId: 2,
      documentId: 'child-current',
      url: 'https://speakerdeck.com/player/next',
    });
    expect(ports[3].postMessage).toHaveBeenCalledWith({
      type: 'updateSiteKeys',
      url: 'https://speakerdeck.com/player/next',
    });
    [ports[0], ports[1], ports[2], ports[4]].forEach((port) => {
      expect(port.postMessage).not.toHaveBeenCalled();
    });
  });

  test('ignores documents without a connected content script', () => {
    refresh({
      tabId: 1,
      frameId: 2,
      documentId: 'disconnected',
      url: 'https://example.com/',
    });
    ports.forEach((port) => expect(port.postMessage).not.toHaveBeenCalled());
  });
});
