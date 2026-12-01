/* Christmas dressing for the loading scenes -- behaviour.
 *
 * Pairs with festive.css. pick.js loads both in December (and never otherwise),
 * ahead of whichever scene it chose, so by the time loader.js, sorter.js or
 * crew.js runs, window.PrecisFestive is either here or the scene is undressed.
 * Each scene asks for two things and knows nothing else about the season:
 *
 *   PrecisFestive.copy(scene)     -> { kickers, headline }   its status copy
 *   PrecisFestive.decorate(host)  hangs the lights and starts the snow
 *
 * To retire it by hand, see FESTIVE in pick.js. Nothing here needs undoing
 * when a scene is torn down: the layer is a child of the mount point and
 * leaves with it.
 */
(function (global) {
  'use strict';

  /* Same count and spacing as the site's own string (ChristmasDecor.jsx and
     .christmas-light in App.css), so when a scene hands over to the page the
     bulbs are already where the page hangs them. */
  var LIGHT_COUNT = 48;
  var FLAKE_COUNT = 30;

  var HEADLINE = 'Wrapping today’s <span>edition.</span>';

  /* One list per scene, the same length as the one it replaces: each still
     describes what that scene is visibly doing. */
  var KICKERS = {
    loader: [
      'Untangling the lights',
      'Checking the list twice',
      'Ranking what changed',
      'Wrapping the brief'
    ],
    sorter: [
      'Reading the wish list',
      'Scanning the sources',
      'Sorting naughty from nice',
      'Ranking what changed',
      'Wrapping the brief'
    ],
    crew: [
      'Clocking in at the workshop',
      'Stamping the stories',
      'Loading the sleigh',
      'Laying out the page',
      'Wrapping the brief'
    ]
  };

  /* A fixed sequence rather than Math.random(): the boot splash and the app's
     own loader are two mounts of the same scene, one fading into the other,
     and the snow should not rearrange itself at that moment. */
  function sequence(seed) {
    var state = seed;
    return function () {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
  }

  function prefersReducedMotion() {
    return (
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function el(tag, className) {
    var node = document.createElement(tag);
    node.className = className;
    return node;
  }

  function buildLights() {
    var lights = el('div', 'xm__lights');
    for (var i = 0; i < LIGHT_COUNT; i++) {
      lights.appendChild(el('span', 'xm__light'));
    }
    return lights;
  }

  function buildSnow() {
    var snow = el('div', 'xm__snow');
    var next = sequence(1225);
    for (var i = 0; i < FLAKE_COUNT; i++) {
      var flake = el('span', 'xm__flake');
      var fall = 9 + next() * 9;
      // Set through the CSSOM, not a style attribute: the site's
      // Content-Security-Policy allows the former and not the latter.
      flake.style.setProperty('--x', (next() * 100).toFixed(2) + '%');
      flake.style.setProperty('--size', (3 + next() * 5).toFixed(1) + 'px');
      flake.style.setProperty('--sway', (next() * 60 - 30).toFixed(0) + 'px');
      flake.style.setProperty('--fall', fall.toFixed(2) + 's');
      // Negative, so the sky is already full when the scene first paints.
      flake.style.setProperty('--delay', (-next() * fall).toFixed(2) + 's');
      flake.style.setProperty('--fade', (0.45 + next() * 0.5).toFixed(2));
      snow.appendChild(flake);
    }
    return snow;
  }

  function decorate(host) {
    if (!host || host.querySelector('.xm')) return;

    var layer = el('div', 'xm');
    // The mount point is a live status region; none of this is news.
    layer.setAttribute('aria-hidden', 'true');
    layer.appendChild(buildLights());
    // Snow is nothing but motion, so there is no still version of it to show.
    if (!prefersReducedMotion()) layer.appendChild(buildSnow());
    host.appendChild(layer);
  }

  function copy(scene) {
    return { kickers: KICKERS[scene] || null, headline: HEADLINE };
  }

  global.PrecisFestive = { copy: copy, decorate: decorate };
})(window);
