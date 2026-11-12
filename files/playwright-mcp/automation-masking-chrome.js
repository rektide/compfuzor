// automation-masking-chrome.js — Chrome twin of automation-masking.js:
// mask ONLY navigator.webdriver and TRIPWIRE every probe of it.
//
// Why only webdriver: branded Chrome under CDP already reports stock values
// for plugins (5 entries), mimeTypes, and pdfViewerEnabled, so re-masking
// those would replace real native objects with synthetic ones — pure risk,
// no benefit. The one automation tell is navigator.webdriver, which Chrome
// reports as true for a CDP-pipe session once the
// --disable-blink-features=AutomationControlled launch flag is neutralized
// (see playwright-chrome.json's guard arg).
//
// Masked surface (value a regular Chrome reports):
//   navigator.webdriver -> false
//
// Instrumentation: every read (including `typeof navigator.webdriver`,
// destructuring, Reflect.get) and every Function.prototype.toString
// native-check of our getter fires a console.warn naming the kind and the
// caller's stack site, while the getter still answers native-shaped
// toString() so the instrumentation does not become its own tell.
//
// Known gaps (in-operator style probes): `'webdriver' in navigator` and
// hasOwnProperty do not invoke getters and are not observable without a
// navigator Proxy, which would be a larger fingerprint seam than the signal.
(function () {
  'use strict';

  var PREFIX = '[automation-masking]';
  var seen = {};

  function callerSite() {
    try {
      var lines = String(new Error().stack || '').split('\n');
      for (var i = 1; i < lines.length && i < 7; i++) {
        var line = lines[i].replace(/^\s*at\s*/, '').trim();
        if (line.indexOf('automation-masking') === -1 && line.indexOf(PREFIX) === -1) {
          return line.slice(0, 180);
        }
      }
      return 'unknown';
    } catch (error) {
      return 'unknown';
    }
  }

  function report(kind) {
    try {
      var who = callerSite();
      var signature = kind + ':webdriver:' + who;
      var repeat = seen[signature] ? ' (repeat)' : '';
      seen[signature] = true;
      console.warn(PREFIX + ' ' + kind + ' webdriver' + repeat + ' <- ' + who);
    } catch (error) {}
  }

  var getter = function () {
    report('read');
    return false;
  };
  try { Object.defineProperty(getter, 'name', { value: 'webdriver' }); } catch (error) {}
  Object.defineProperty(Navigator.prototype, 'webdriver', {
    get: getter,
    enumerable: true,
    configurable: true,
  });

  // Native-object checks: Function.prototype.toString on our getter must
  // answer with a native-looking string, and the check itself is reported.
  var origToString = Function.prototype.toString;
  var toStringWrapper = function toString() {
    if (this === getter) {
      report('native-check');
      return 'function webdriver() {\n    [native code]\n}';
    }
    return origToString.call(this);
  };
  try { Object.defineProperty(toStringWrapper, 'name', { value: 'toString' }); } catch (error) {}
  Function.prototype.toString = toStringWrapper;
})();
