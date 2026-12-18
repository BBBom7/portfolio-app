// Face ID starts by itself on the locked screen (B, 18 Dec 2026): the request waits until the app is on screen and
// has the focus, and is made once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { whenInFront } from '../js/lock.js';

/** A page that can be shown, hidden, focused and blurred, and a queue for the first look. */
function phone({ visible = true, focused = true } = {}) {
  const doc = Object.assign(new EventTarget(), {
    visibilityState: /** @type {DocumentVisibilityState} */ (visible ? 'visible' : 'hidden'),
    hasFocus: () => focused,
  });
  const win = new EventTarget();
  /** @type {Array<() => void>} */
  const queue = [];
  return {
    doc, win, later: (/** @type {() => void} */ fn) => { queue.push(fn); },
    flush: () => { for (const fn of queue.splice(0)) fn(); },
    show: () => { doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange')); },
    hide: () => { doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange')); },
    focus: () => { focused = true; win.dispatchEvent(new Event('focus')); },
  };
}

test('an app already in front starts once, just after the screen that asked is on the page', () => {
  const p = phone();
  let runs = 0;
  whenInFront(() => { runs++; }, p);
  assert.equal(runs, 0, 'not before the screen is on the page');
  p.flush();
  assert.equal(runs, 1);
  p.hide(); p.show(); p.focus();
  assert.equal(runs, 1, 'once, however often it comes back to the front');
});

test('an app in the background starts when it is shown and has the focus, not before', () => {
  const p = phone({ visible: false, focused: false });
  let runs = 0;
  whenInFront(() => { runs++; }, p);
  p.flush();
  assert.equal(runs, 0, 'hidden');
  p.show();
  assert.equal(runs, 0, 'shown, without the focus yet');
  p.focus();
  assert.equal(runs, 1);
  p.hide(); p.show();
  assert.equal(runs, 1);
});

test('a start that is called off never runs', () => {
  const p = phone({ visible: false });
  let runs = 0;
  const stop = whenInFront(() => { runs++; }, p);
  stop();
  p.flush(); p.show(); p.focus();
  assert.equal(runs, 0);
});
