/* Chooses which loading scene this visit gets, and loads it.
 *
 * public/loader/ holds interchangeable scenes -- a stylesheet and a
 * script each, all defining the same window.PrecisLoader:
 *
 *   loader   the wire desk       preview: loader.html
 *   sorter   the sorting line    preview: sorter.html
 *   crew     the workshop        preview: crew.html
 *
 * and a seasonal one, which has the page to itself around New Year:
 *
 *   fireworks  New Year's Eve    preview: fireworks.html
 *
 * Otherwise one of the three is picked at random on every page load. The boot
 * splash and the app's own loader (NewsLoader.jsx) both go through
 * window.PrecisLoader, so they always show the same scene within a visit.
 *
 * To pin one scene for everybody, leave only its name in SCENES. To look at a
 * particular one, add ?loader=<name> to the address.
 *
 * In December those three are also dressed for Christmas: festive.css and
 * festive.js are loaded around it, and the scene picks them up by itself. See
 * FESTIVE below; ?festive=on and ?festive=off override the calendar.
 */
(function () {
  'use strict';

  var SCENES = ['loader', 'sorter', 'crew'];

  /* 27 December to 7 January, by the reader's clock. The three scenes above are
     only set aside meanwhile: they come back by themselves on the 8th, and the
     fireworks next December, with no deploy either way. To switch it off by
     hand, make this false. */
  var today = new Date();
  var NEW_YEAR =
    (today.getMonth() === 11 && today.getDate() >= 27) ||
    (today.getMonth() === 0 && today.getDate() <= 7);

  // The address can only choose from the list; it is never used as a path.
  var asked = /[?&]loader=([a-z]+)(?:&|$)/.exec(window.location.search);
  var name = asked && SCENES.concat('fireworks').indexOf(asked[1]) !== -1
    ? asked[1]
    : NEW_YEAR ? 'fireworks' : SCENES[Math.floor(Math.random() * SCENES.length)];

  /* December, plus New Year's Day. Only the loading scenes are dressed; the
     pages themselves are not. Date-gated so the dressing retires itself and
     comes back next year with no deploy either way; to switch it off by hand,
     make this false. */
  var FESTIVE = today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() === 1);

  var forced = /[?&]festive=(on|off)(?:&|$)/.exec(window.location.search);
  if (forced) FESTIVE = forced[1] === 'on';
  // The fireworks are their own occasion; Christmas has no dressing for them.
  if (name === 'fireworks') FESTIVE = false;

  /* document.write, on purpose. Written during parsing, these two tags behave
     exactly like the static <link> and <script> they replace: the stylesheet
     blocks rendering and the script runs before the app bundle, so
     window.PrecisLoader exists by the time main.jsx and NewsLoader look for
     it. Elements appended with the DOM API load asynchronously instead, and
     the app could then start before its loader had arrived -- with the boot
     splash mounting late and never being dismissed. This file is a plain
     same-origin parser-inserted script, which is the case document.write is
     still reliable for.

     The festive pair goes either side of the scene's own stylesheet and
     script: its sheet after the scene's, because it overrides the scene's
     colours at equal specificity, and its script before, because the scene
     reads window.PrecisFestive as it starts. */
  document.write(
    '<link rel="stylesheet" href="/loader/' + name + '.css" />' +
    (FESTIVE
      ? '<link rel="stylesheet" href="/loader/festive.css" />' +
        '<script src="/loader/festive.js"><\/script>'
      : '') +
    '<script src="/loader/' + name + '.js"><\/script>'
  );
})();
