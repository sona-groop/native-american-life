// SPDX-License-Identifier: AGPL-3.0-or-later
// Native American Life: twelve games with 200 levels each, tests, saving,
// daily quests and achievements. The Linux, phone, Windows and web apps all
// use this same file. Copyright (C) 2026 Carol and Josh (jhdrummer3).
//
// A round is a small machine: startRound() makes it, roundStart() gives the
// first things to say, roundPress(R, buttonId), roundKey(R, key) and
// roundTick(R, seconds) move it on. Each returns a list of events:
// { say, sound, pan, urgent }. When R.over is true the round is finished and
// already recorded in the save (R.result tells what happened).
"use strict";
var VERSION = "1.5.1";
var LEVELS = 200;
var GAMES = [
  { id: "match", name: "Matching Game", about: "Turn over cards and find the pairs: nations, people, homes, foods, tools and place names.", music: "harvest" },
  { id: "trivia", name: "Culture Quiz", about: "Five questions a level, about nations, history, food, art and life today.", music: "cedar" },
  { id: "truth", name: "True or Not True", about: "Hear a statement and decide if it is true. Then hear the facts behind it.", music: "mesa" },
  { id: "whoami", name: "Who or What Am I?", about: "Listen to a clue and guess the person, the nation or the thing. Press H for a second clue.", music: "stars" },
  { id: "lands", name: "Homelands", about: "Where is each nation's homeland? What do the names of states and places mean?", music: "prairie" },
  { id: "spell", name: "Spelling Trail", about: "Hear a word and spell it, letter by letter.", music: "river" },
  { id: "count", name: "Harvest Counting", about: "Counting, adding, taking away, times tables and sharing, with foods from the garden.", music: "harvest" },
  { id: "rice", name: "Wild Rice Canoe", about: "Steer a canoe by ear. Move under the ripe rice as it falls, and keep away from the rocks.", music: "canoe" },
  { id: "drum", name: "Drum Echo", about: "Listen to a pattern of drum, rattle, flute and jingles, then play it back.", music: null },
  { id: "moccasin", name: "Moccasin Game", about: "A stone is hidden under a moccasin. Listen as the moccasins trade places, then say where it is.", music: "snow" },
  { id: "snake", name: "Snow Snake", about: "A winter throwing sport. Listen to the rising sound, and throw when it is highest.", music: null },
  { id: "lacrosse", name: "Lacrosse Shot", about: "Listen for the goalie, then shoot where the goal is open.", music: null }
];
var STORY = {}; STORIES.forEach(function (s) { STORY[s.id] = s; });
var GAME = {}; GAMES.forEach(function (g) { GAME[g.id] = g; });
var DIFFICULTY = { Easy: { speed: 0.75 }, Normal: { speed: 1 }, Hard: { speed: 1.3 } };

// ---- Little helpers -------------------------------------------------------------------
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function makeRng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hashText(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
function levelRng(game, level) { return makeRng(hashText(game) + level * 7919); }
function shuffle(a, rng) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function pick(a, rng) { return a[Math.floor(rng() * a.length)]; }
function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
function todayString(d) { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function dayBefore(s) { var p = s.split("-").map(Number), d = new Date(p[0], p[1] - 1, p[2] - 1); return todayString(d); }
function tierOf(L) { return L <= 60 ? 1 : L <= 130 ? 2 : 3; }
function inOrder(list, name) { return shuffle(list, makeRng(hashText("order " + name))); }
// The words two answers share. "Navajo" and "Navajo and Ute" must never be two choices of one question.
function shares(a, b) { var w = b.toLowerCase().split(/[^a-z']+/).filter(function (x) { return x.length > 3 && ["pueblo", "people", "tribes", "language", "name"].indexOf(x) < 0; }); return a.toLowerCase().split(/[^a-z']+/).some(function (x) { return w.indexOf(x) >= 0; }); }

// ---- The question pool, made from everything in nations.js and library.js ---------------
var FOOD_THINGS = ["Three Sisters", "Pemmican", "Piki", "Hominy", "Succotash", "Manoomin", "Wojapi", "Maple sugar"];
var POOL = (function () {
  var out = TRIVIA.map(function (t) { return { subject: t.subject, tier: t.tier, q: t.q, a: t.a, wrong: function () { return t.wrong; } }; });
  function add(subject, tier, q, a, wrong) { out.push({ subject: subject, tier: Math.min(3, tier), q: q, a: a, wrong: wrong }); }
  NATIONS.forEach(function (n) {
    var far = NATIONS.filter(function (m) { return m.region !== n.region; });
    if (!shares(n.name, n.known)) add("nations", n.tier, "Which nation is known for " + n.known + "?", n.name, function () { return NATIONS.filter(function (m) { return m !== n && Math.abs(m.tier - n.tier) <= 1; }).map(function (m) { return m.name; }); });
    add("lands", n.tier, "Where is the homeland of the " + n.name + "?", n.home, function () { return far.filter(function (m) { return !shares(m.home, n.home); }).map(function (m) { return m.home; }); });
    add("lands", n.tier + 1, "In which part of the continent is the homeland of the " + n.name + "?", REGIONS[n.region], function () { return Object.keys(REGIONS).filter(function (r) { return r !== n.region; }).map(function (r) { return REGIONS[r]; }); });
  });
  PEOPLE.forEach(function (p) {
    if (!shares(p.name, p.did)) add("people", p.tier, "Who " + p.did + "?", p.name, function () { return PEOPLE.filter(function (x) { return x !== p && Math.abs(x.tier - p.tier) <= 1; }).map(function (x) { return x.name; }); });
    add("people", p.tier + 1, "To which nation does the story of " + p.name + " belong?", p.nation, function () { return PEOPLE.filter(function (x) { return !shares(x.nation, p.nation); }).map(function (x) { return x.nation; }); });
  });
  PLACES.forEach(function (p) {
    if (!/^(a town|named|from an)/.test(p.means)) add("places", p.tier, "What does the name " + p.name + " mean?", p.means, function () { return PLACES.filter(function (x) { return x !== p && !/^(a town|named|from an)/.test(x.means) && x.means !== p.means; }).map(function (x) { return x.means; }); });
    if (!/^(an|a name)/.test(p.from) && p.name.slice(0, 5) !== p.from.replace(/^the /, "").slice(0, 5) && !shares(p.name, p.from)) add("places", p.tier + 1, "Which people or language gave us the name " + p.name + "?", p.from, function () { return PLACES.filter(function (x) { return !/^(an|a name)/.test(x.from) && !shares(x.from, p.from) && !shares(x.from, p.name); }).map(function (x) { return x.from; }); });
  });
  THINGS.forEach(function (t) {
    add(FOOD_THINGS.indexOf(t.a) >= 0 ? "foods" : "things", t.tier, "What is this? " + t.b + ".", t.a, function () { return THINGS.filter(function (x) { return x !== t && (FOOD_THINGS.indexOf(x.a) >= 0) === (FOOD_THINGS.indexOf(t.a) >= 0); }).map(function (x) { return x.a; }); });
  });
  return out;
})();
// A question ready to play: { q, a, choices, why }.
function dress(q, n, rng) {
  var seen = {}, wrong = []; seen[q.a.toLowerCase()] = 1;
  shuffle(q.wrong(), rng).forEach(function (w) { if (wrong.length < n - 1 && !seen[w.toLowerCase()]) { seen[w.toLowerCase()] = 1; wrong.push(w); } });
  return { q: q.q, a: cap(q.a), choices: shuffle([q.a].concat(wrong), rng).map(cap) };
}
var TRUE_WORD = "True", FALSE_WORD = "Not true";
function truthQuestion(t) { return { q: t.q, a: t.a ? TRUE_WORD : FALSE_WORD, choices: [TRUE_WORD, FALSE_WORD], why: t.why }; }
// More true or not true statements, made from the nations and people.
function madeTruth(rng, tier) {
  var good = rng() < 0.5, all;
  if (rng() < 0.5) {
    all = NATIONS.filter(function (n) { return n.tier <= tier; });
    var n = pick(all, rng), o = pick(NATIONS.filter(function (m) { return m.region !== n.region && !shares(m.home, n.home); }), rng);
    return { q: "The homeland of the " + n.name + " is " + (good ? n.home : o.home) + ".", a: good, why: "The homeland of the " + n.name + " is " + n.home + "." };
  }
  all = PEOPLE.filter(function (p) { return p.tier <= tier && !shares(p.name, p.did); });
  var p = pick(all, rng), x = pick(all.filter(function (y) { return y !== p; }), rng);
  return { q: p.name + " " + (good ? p.did : x.did) + ".", a: good, why: p.name + ", " + p.nation + ", " + p.did + "." };
}

// ---- Making a round -------------------------------------------------------------------
// ctx: { save, difficulty, rng (for things that change every play), sayLanes }
function startRound(gameId, level, ctx) {
  var R = { game: gameId, level: level, ctx: ctx, rng: ctx.rng || makeRng(Date.now() >>> 0), lr: levelRng(gameId, level), buttons: [], cols: 2, ver: 0, over: false, prompt: "", intro: "", counts: {}, mistakes: 0, t: 0, digits: true, hint: false };
  R.speed = (DIFFICULTY[ctx.difficulty] || DIFFICULTY.Normal).speed;
  R.title = gameId === "test" ? testOf(level).name : GAME[gameId].name + ", level " + level;
  MAKERS[gameId](R);
  return R;
}
function testOf(id) { return TESTS.filter(function (t) { return t.id === id; })[0]; }
function roundStart(R) { return [{ say: R.title + ". " + R.intro, urgent: true }].concat(R.startEvents || []); }
function roundPress(R, id) { if (R.over) return []; return R.press(id) || []; }
function roundKey(R, key) {
  if (R.over) return [];
  if (key === "repeat") return [{ say: R.repeat ? R.repeat() : R.prompt, urgent: true }];
  if (key === "hint") return R.hintFn ? R.hintFn() : [{ say: "There is no hint in this game. Press R to hear it again.", urgent: true }];
  if (R.key) { var ev = R.key(key); if (ev) return ev; }
  if (R.digits && /^[1-9]$/.test(key)) { var b = R.buttons[parseInt(key, 10) - 1]; if (b) return roundPress(R, b.id); }
  return [];
}
function roundTick(R, dt) { if (R.over || !R.tick) return []; R.t += dt; return R.tick(dt) || []; }
function setButtons(R, list) { R.buttons = list; R.ver++; }
function finishRound(R, passed, stars, summary) {
  R.over = true; R.passed = passed; R.stars = passed ? stars : 0; R.summary = summary;
  R.result = recordResult(R.ctx.save, R);
  return [{ sound: passed ? (stars === 3 ? "fanfare" : "levelup") : "miss" }];
}
function starText(n) { return n === 3 ? "Three stars, perfect!" : n === 2 ? "Two stars." : n === 1 ? "One star." : "No stars yet."; }
var MAKERS = {};

// Every question game: R.qs is a list of { q, a, choices, why, clue }.
var PRAISE = ["Right!", "Correct!", "Well done!", "Yes!", "Good listening!"];
function quiz(R, stat) {
  var n = R.qs.length, need = Math.ceil(n * 0.6);
  R.qi = 0; R.right = 0; R.streak = 0; R.cols = R.qs[0].choices.length === 2 ? 2 : 1;
  function ask() { var q = R.qs[R.qi]; R.prompt = "Question " + (R.qi + 1) + " of " + n + ": " + q.q; setButtons(R, q.choices.map(function (c, i) { return { id: String(i), label: c }; })); }
  function read() { var q = R.qs[R.qi]; return R.prompt + " " + q.choices.map(function (c, i) { return (i + 1) + ", " + c + "."; }).join(" "); }
  ask(); R.startEvents = [{ say: read() }]; R.repeat = read;
  if (R.hint) R.hintFn = function () { var q = R.qs[R.qi]; if (!q.used) { q.used = true; R.hints = (R.hints || 0) + 1; R.prompt += " Second clue: " + q.clue; } return [{ sound: "sparkle" }, { say: "Second clue: " + q.clue, urgent: true }]; };
  R.press = function (id) {
    var q = R.qs[R.qi], c = q.choices[parseInt(id, 10)], ev = [], msg; if (c === undefined) return [];
    if (c === q.a) { R.right++; R.streak++; R.counts[stat] = (R.counts[stat] || 0) + 1; ev.push({ sound: R.streak === 3 ? "streak" : "right" }); msg = pick(PRAISE, R.rng); }
    else { R.streak = 0; R.mistakes++; ev.push({ sound: "wrong" }); msg = "Not quite. The answer is " + q.a.replace(/\.$/, "") + "."; }
    if (q.why) msg += " " + q.why;
    R.qi++;
    if (R.qi < n) { ask(); ev.push({ say: msg + " " + read(), urgent: true }); return ev; }
    ev.push({ say: msg, urgent: true });
    var score = "You got " + R.right + " of " + n + " right.";
    if (R.game === "test") {
      R.percent = Math.round(R.right * 100 / n); R.grade = R.percent >= 90 ? "A" : R.percent >= 80 ? "B" : R.percent >= 70 ? "C" : R.percent >= 60 ? "D" : "F";
      var ok = R.percent >= 70;
      return ev.concat(finishRound(R, ok, R.percent >= 90 ? 3 : R.percent >= 80 ? 2 : 1, msg + " " + score + " That is " + R.percent + " percent, grade " + R.grade + ". " + (ok ? "You passed the test!" : "You need 70 percent to pass. Read in the culture library, and try again.")));
    }
    var passed = R.right >= need, stars = R.right === n && !(R.hints > 1) ? 3 : R.right >= n - 1 ? 2 : 1;
    if (R.right === n) R.counts.perfect = 1;
    return ev.concat(finishRound(R, passed, stars, msg + " " + score + " " + (passed ? starText(stars) : "You need " + need + " right to pass. Try again!")));
  };
}
// Five questions for a level. The list is walked in a fixed order, so neighboring levels differ.
function levelQuestions(R, name, pool, n) {
  var L = R.level, tier = tierOf(L), first = tier === 1 ? 1 : tier === 2 ? 61 : 131;
  var now = inOrder(pool.filter(function (q) { return q.tier === tier; }), name + tier), old = inOrder(pool.filter(function (q) { return q.tier < tier; }), name + "old"), out = [], i;
  var fresh = tier === 1 ? n : n - 1, step = (L - first) * fresh;
  // Each time around the list, the order is new.
  for (i = 0; i < fresh; i++) { var turn = Math.floor((step + i) / now.length), one = shuffle(now, makeRng(hashText(name) + turn))[(step + i) % now.length]; if (out.indexOf(one) < 0) out.push(one); }
  for (i = 0; out.length < n; i++) { var q = (old.length ? old : now)[((L - first) + i * 7) % (old.length || now.length)]; if (out.indexOf(q) < 0) out.push(q); }
  return shuffle(out, R.lr);
}

// ---- 1. Matching Game ---------------------------------------------------------------
var MATCH_MODES = {
  twin: { how: "Every card has a twin that is just the same." },
  things: { how: "Match each thing with what it is.", list: function () { return THINGS.map(function (t) { return { a: t.a, b: t.b, tier: t.tier }; }); } },
  nations: { how: "Match each nation with what it is known for.", list: function () { return NATIONS.filter(function (n) { return !shares(n.name, n.known); }).map(function (n) { return { a: n.name, b: cap(n.known), tier: n.tier }; }); } },
  people: { how: "Match each person with what they did.", list: function () { return PEOPLE.map(function (p) { return { a: p.name, b: cap(p.did), tier: p.tier }; }); } },
  places: { how: "Match each place with the meaning of its name.", list: function () { return PLACES.filter(function (p) { return !/^(a town|named|from an)/.test(p.means); }).map(function (p) { return { a: p.name, b: "Name means: " + p.means, tier: p.tier }; }); } }
};
MAKERS.match = function (R) {
  var L = R.level, pairs = Math.min(12, 2 + Math.floor((L - 1) / 18));
  var mode = L <= 8 ? "twin" : ["things", "nations", "people", "places", "twin"][L % 5];
  var list = (mode === "twin" ? THINGS.map(function (t) { return { a: t.a, b: t.a, more: t.b, tier: t.tier }; }) : MATCH_MODES[mode].list());
  var pool = list.filter(function (x) { return x.tier <= tierOf(L); }), used = {}, chosen = [];
  shuffle(pool, R.lr).forEach(function (x) { if (chosen.length < pairs && !used[x.b]) { used[x.b] = 1; chosen.push(x); } });
  var cards = [];
  chosen.forEach(function (c, i) { cards.push({ face: c.a, pair: i, sound: i % 8 }, { face: c.b, pair: i, sound: i % 8 }); });
  R.cards = shuffle(cards, R.rng).map(function (c, i) { c.n = i + 1; c.up = false; c.done = false; return c; });
  R.mode = mode; R.found = 0; R.pairs = pairs; R.first = null; R.down = null; R.cols = pairs <= 3 ? 2 : pairs <= 6 ? 3 : 4; R.digits = R.cards.length <= 9;
  var how = MATCH_MODES[mode].how;
  R.intro = R.cards.length + " cards, " + pairs + " pairs. " + how + " Choose a card to turn it over. Remember where each one is!";
  R.prompt = how;
  function label(c) { return "Card " + c.n + (c.done ? ": " + c.face + ", matched" : c.up ? ": " + c.face : ""); }
  function refresh() { R.prompt = how + " " + R.found + " of " + R.pairs + " pairs found."; setButtons(R, R.cards.map(function (c) { return { id: String(c.n), label: label(c) }; })); }
  function turnDown() { if (R.down) { R.down.forEach(function (c) { c.up = false; }); R.down = null; R.downAt = 0; } }
  refresh();
  R.repeat = function () { return R.prompt + (R.first ? " Card " + R.first.n + " is turned over: " + R.first.face + "." : ""); };
  R.press = function (id) {
    turnDown();
    var c = R.cards[parseInt(id, 10) - 1]; if (!c) return [];
    var pan = ((c.n - 1) % R.cols) / Math.max(1, R.cols - 1) * 1.4 - 0.7;
    if (c.done) return [{ say: "Card " + c.n + " is already matched: " + c.face + ".", urgent: true }];
    if (c.up) return [{ say: "Card " + c.n + " is already turned over: " + c.face + ". Choose another card.", urgent: true }];
    c.up = true;
    if (!R.first) { R.first = c; refresh(); return [{ sound: "card" + c.sound, pan: pan }, { say: "Card " + c.n + ": " + c.face + ".", urgent: true }]; }
    var a = R.first; R.first = null;
    if (a.pair === c.pair) {
      a.done = c.done = true; R.found++; R.counts.matches = (R.counts.matches || 0) + 1; refresh();
      var ch = chosen[c.pair], msg = "Card " + c.n + ": " + c.face + ". A match!" + (mode === "twin" ? " " + ch.a + ": " + ch.more + "." : " It goes with " + a.face + ".");
      if (R.found === R.pairs) {
        var stars = R.mistakes <= R.pairs ? 3 : R.mistakes <= R.pairs * 2 ? 2 : 1;
        return [{ sound: "match", pan: pan }, { say: msg, urgent: true }].concat(finishRound(R, true, stars, "You found all " + R.pairs + " pairs with " + plural(R.mistakes, "miss", "misses") + ". " + starText(stars)));
      }
      return [{ sound: "match", pan: pan }, { say: msg + " " + (R.pairs - R.found) + " to go.", urgent: true }];
    }
    R.mistakes++; R.down = [a, c]; R.downAt = R.t + 2.5; refresh();
    return [{ sound: "card" + c.sound, pan: pan }, { sound: "miss", pan: pan }, { say: "Card " + c.n + ": " + c.face + ". Not a match with card " + a.n + ", " + a.face + ".", urgent: true }];
  };
  R.tick = function () { if (R.down && R.t >= R.downAt) { turnDown(); refresh(); } return []; };
};

// ---- 2 to 5. The question games ----------------------------------------------------------
MAKERS.trivia = function (R) {
  var n = R.level <= 20 ? 3 : 4;
  R.qs = levelQuestions(R, "trivia", POOL.filter(function (q) { return q.subject !== "lands"; }), 5).map(function (q) { return dress(q, n, R.lr); });
  R.intro = "5 questions. Get 3 right to pass the level. Use the number keys, or choose an answer.";
  quiz(R, "trivia");
};
MAKERS.truth = function (R) {
  var L = R.level, tier = tierOf(L), pool = inOrder(TRUEFALSE.filter(function (t) { return t.tier <= tier; }), "truth" + tier), out = [], seen = {};
  for (var i = 0; i < 2; i++) out.push(pool[((L - 1) * 2 + i) % pool.length]);
  out.forEach(function (t) { seen[t.q] = 1; });
  while (out.length < 5) { var m = madeTruth(R.lr, tier); if (!seen[m.q]) { seen[m.q] = 1; out.push(m); } }
  R.qs = shuffle(out, R.lr).map(truthQuestion);
  R.intro = "5 statements. Press 1 for true, or 2 for not true. Get 3 right to pass.";
  quiz(R, "truth");
};
MAKERS.whoami = function (R) {
  var L = R.level, tier = tierOf(L), out = [], seen = {}, kinds = ["person", "thing", "nation"], guard = 0;
  while (out.length < 5 && guard++ < 500) {
    var kind = kinds[(out.length + L) % 3], q, x, far;
    if (kind === "person") {
      x = pick(PEOPLE.filter(function (p) { return p.tier <= tier && !shares(p.name, p.did); }), R.lr);
      q = { q: "I am the person who " + x.did + ". Who am I?", a: x.name, wrong: PEOPLE.filter(function (p) { return p !== x; }).map(function (p) { return p.name; }), clue: "My nation is " + x.nation + "." };
    } else if (kind === "thing") {
      x = pick(THINGS.filter(function (t) { return t.tier <= tier; }), R.lr);
      q = { q: x.b + ". What am I?", a: x.a, wrong: THINGS.filter(function (t) { return t !== x; }).map(function (t) { return t.a; }), clue: "My name starts with the letter " + x.a[0] + "." };
    } else {
      x = pick(NATIONS.filter(function (n) { return n.tier <= tier && !shares(n.name, n.known) && !shares(n.name, n.home); }), R.lr); far = NATIONS.filter(function (n) { return n.region !== x.region; });
      q = { q: "Our homeland is " + x.home + ". Which nation are we?", a: x.name, wrong: far.map(function (n) { return n.name; }), clue: "We are known for " + x.known + "." };
    }
    if (seen[x.name || x.a]) continue;
    seen[x.name || x.a] = 1;
    var d = dress({ q: q.q, a: q.a, wrong: (function (w) { return function () { return w; }; })(q.wrong) }, L <= 20 ? 3 : 4, R.lr); d.clue = q.clue; out.push(d);
  }
  R.qs = out; R.hint = true;
  R.intro = "5 riddles. Get 3 right to pass. Press H for a second clue. You may use one clue and still get three stars.";
  quiz(R, "riddles");
};
MAKERS.lands = function (R) {
  R.qs = levelQuestions(R, "lands", POOL.filter(function (q) { return q.subject === "lands" || q.subject === "places"; }), 5).map(function (q) { return dress(q, R.level <= 20 ? 3 : 4, R.lr); });
  R.intro = "5 questions about homelands and place names. Get 3 right to pass.";
  quiz(R, "lands");
};
var TEST_SUBJECTS = { nations: ["nations", "lands"], people: ["people"], history: ["history"], places: ["places"], foods: ["foods"], arts: ["arts", "homes", "music", "things"], language: ["language", "stories"], science: ["science", "nature", "sports"], today: ["today", "family"] };
MAKERS.test = function (R) {
  var subs = TEST_SUBJECTS[R.level], rng = R.rng, n = R.level === "all" ? 40 : 20;
  var pool = POOL.filter(function (q) { return !subs || subs.indexOf(q.subject) >= 0; }).map(function (q) { return dress(q, 4, rng); });
  TRUEFALSE.forEach(function (t) { if (!subs || subs.indexOf(t.subject) >= 0) { var q = truthQuestion(t); q.q = "True or not true? " + q.q; pool.push(q); } });
  R.qs = shuffle(pool, rng).slice(0, n);
  R.intro = R.qs.length + " questions, new ones each time. You need 70 percent to pass. Take your time.";
  quiz(R, "testRight");
};

// ---- 6. Spelling Trail ------------------------------------------------------------------
MAKERS.spell = function (R) {
  var L = R.level, len = function (w) { return w.w.replace(/ /g, "").length; };
  var band = L <= 40 ? [3, 4] : L <= 80 ? [5, 5] : L <= 120 ? [6, 7] : L <= 160 ? [8, 9] : [10, 99], from = L <= 40 ? 1 : L <= 80 ? 41 : L <= 120 ? 81 : L <= 160 ? 121 : 161;
  var order = inOrder(WORDS.filter(function (w) { return len(w) >= band[0] && len(w) <= band[1]; }), "spell" + band[0]), k = L - from, m = order.length, trip = Math.floor(k * 3 / m);
  R.words = [0, 1, 2].map(function (i) { return order[(k * 3 + i * (1 + trip)) % m]; });
  if (R.words[0] === R.words[1] || R.words[1] === R.words[2] || R.words[0] === R.words[2]) R.words = [0, 1, 2].map(function (i) { return order[(k + i) % m]; });
  R.wi = 0; R.cols = 4; R.digits = false; R.hint = true;
  R.intro = "Spell 3 words. Listen to each word, then choose its letters in order, or type them. Press F6 for a hint, or F5 to hear the word again.";
  function spellOut(s) { return s.toUpperCase().split("").map(function (ch) { return ch === " " ? "space" : ch; }).join(", "); }
  function begin() {
    var w = R.words[R.wi]; R.target = w.w.replace(/ /g, ""); R.have = ""; R.wordMistakes = 0;
    R.tiles = shuffle(R.target.split(""), R.rng).map(function (ch, i) { return { ch: ch, used: false, i: i }; }); refresh();
  }
  function shown() { var w = R.words[R.wi].w, out = "", k = 0; for (var i = 0; i < w.length; i++) { if (w[i] === " ") { out += " "; continue; } out += k < R.have.length ? w[i].toUpperCase() : "_"; k++; } return out; }
  function refresh() {
    R.prompt = "Word " + (R.wi + 1) + " of 3: " + shown() + ". Clue: " + R.words[R.wi].clue + ".";
    setButtons(R, R.tiles.map(function (t) { return { id: String(t.i), label: t.used ? t.ch.toUpperCase() + " (used)" : t.ch.toUpperCase() }; }));
  }
  function read() {
    var w = R.words[R.wi];
    return "Spell " + w.w + ". " + w.clue + "." + (R.have ? " So far you have " + spellOut(R.have) + "." : "") + " Letters: " + R.tiles.filter(function (t) { return !t.used; }).map(function (t) { return t.ch.toUpperCase(); }).join(", ") + ".";
  }
  begin(); R.startEvents = [{ say: read() }]; R.repeat = read; R.letters = true;
  function nextLetter() { return R.target[R.have.length]; }
  R.key = function (k) {
    if (!/^[a-z]$/.test(k)) return null;
    var t = R.tiles.filter(function (x) { return !x.used && x.ch === k; })[0] || R.tiles.filter(function (x) { return x.ch === k; })[0];
    if (!t) return [{ sound: "wrong" }, { say: "There is no " + k.toUpperCase() + " in this word.", urgent: true }];
    return R.press(String(t.i));
  };
  R.hintFn = function () { R.mistakes++; R.wordMistakes++; return [{ sound: "sparkle" }, { say: "Hint: the next letter is " + nextLetter().toUpperCase() + ".", urgent: true }]; };
  R.press = function (id) {
    var t = R.tiles[parseInt(id, 10)]; if (!t) return [];
    if (t.used) return [{ say: "You already used that " + t.ch.toUpperCase() + ".", urgent: true }];
    if (t.ch !== nextLetter()) {
      R.mistakes++; R.wordMistakes++;
      return [{ sound: "wrong" }, { say: "Not " + t.ch.toUpperCase() + ". " + (R.wordMistakes >= 2 ? "Here is a hint: the next letter is " + nextLetter().toUpperCase() + "." : "Listen again: " + R.words[R.wi].w + "." + (R.have ? " You have " + spellOut(R.have) + "." : "")), urgent: true }];
    }
    t.used = true; R.have += t.ch;
    if (R.have.length < R.target.length) { refresh(); return [{ sound: "tap" }, { say: t.ch.toUpperCase(), urgent: true }]; }
    var w = R.words[R.wi], done = spellOut(w.w) + ". You spelled " + w.w + "!"; R.counts.words = (R.counts.words || 0) + 1; R.wi++;
    if (R.wi < 3) { begin(); return [{ sound: "right" }, { say: done + " Next word. " + read(), urgent: true }]; }
    var stars = R.mistakes <= 1 ? 3 : R.mistakes <= 4 ? 2 : 1;
    R.wi = 2; refresh();
    return [{ sound: "right" }, { say: done, urgent: true }].concat(finishRound(R, true, stars, "You spelled all 3 words with " + plural(R.mistakes, "mistake") + " and hints. " + starText(stars)));
  };
};

// ---- 7. Harvest Counting -------------------------------------------------------------
var COUNT_THINGS = [["ear of corn", "ears of corn"], ["pumpkin", "pumpkins"], ["squash", "squashes"], ["bean", "beans"], ["acorn", "acorns"], ["blueberry", "blueberries"], ["sunflower seed", "sunflower seeds"], ["salmon", "salmon"], ["basket", "baskets"], ["clay pot", "clay pots"], ["maple cake", "maple cakes"], ["bead", "beads"], ["shell", "shells"], ["cranberry", "cranberries"], ["pecan", "pecans"], ["loaf of bread", "loaves of bread"]];
var COUNT_WHO = ["Anna", "Ben", "Grandmother", "Uncle Ray", "Cousin Lena", "Sam", "Aunt Rose", "Joseph", "Mary", "Grandpa Tom", "Daniel", "Lily"];
function countQuestion(L, rng) {
  var th = pick(COUNT_THINGS, rng), who = pick(COUNT_WHO, rng), r = function (a, b) { return a + Math.floor(rng() * (b - a + 1)); }, a, b, ans, q;
  if (L <= 25) { a = r(1, Math.min(10, 3 + Math.floor(L / 3))); var list = []; for (var i = 0; i < a; i++) list.push(th[0]); q = "Count the " + th[1] + ": " + list.join(", ") + ". How many?"; ans = a; }
  else if (L <= 60) { b = L <= 40 ? 5 : 10; a = r(2, b); b = r(2, b); q = who + " picks " + a + " " + th[1] + ", and then " + b + " more. How many in all?"; ans = a + b; }
  else if (L <= 95) { a = r(6, L <= 78 ? 12 : 20); b = r(2, a - 2); q = who + " has " + a + " " + th[1] + " and gives away " + b + ". How many are left?"; ans = a - b; }
  else if (L <= 125) { if (rng() < 0.5) { a = r(10, 45); b = r(5, 40); q = who + " has " + a + " " + th[1] + " and gets " + b + " more. How many in all?"; ans = a + b; } else { a = r(20, 60); b = r(5, a - 5); q = who + " brings " + a + " " + th[1] + " to market and sells " + b + ". How many are left?"; ans = a - b; } }
  else if (L <= 160) { a = r(2, L <= 142 ? 5 : 9); b = r(2, 10); q = "A garden has " + a + " rows, with " + b + " " + th[1] + " in each row. How many in all?"; ans = a * b; }
  else if (L <= 185) { a = r(2, 9); b = r(2, 10); q = plural(a, "family", "families") + " share " + a * b + " " + th[1] + " equally. How many does each family get?"; ans = b; }
  else { a = r(3, 9); b = r(3, 9); var c = r(2, 12); q = who + " fills " + a + " bags with " + b + " " + th[1] + " each, and has " + c + " more left over. How many in all?"; ans = a * b + c; }
  return { q: q, n: ans };
}
MAKERS.count = function (R) {
  var L = R.level, n = L <= 15 ? 3 : 4; R.qs = [];
  while (R.qs.length < 5) {
    var c = countQuestion(L, R.lr), set = [c.n];
    if (R.qs.some(function (q) { return q.q === c.q; })) continue;
    while (set.length < n) { var d = c.n + Math.floor(R.lr() * 9) - 4; if (d >= 0 && set.indexOf(d) < 0) set.push(d); }
    R.qs.push({ q: c.q, a: String(c.n), choices: set.sort(function (x, y) { return x - y; }).map(String) });
  }
  R.intro = "5 counting questions. Get 3 right to pass. The keys 1 to " + n + " choose the first answer, the second, and so on.";
  quiz(R, "count"); R.cols = n;
};

// ---- 8. Wild Rice Canoe -------------------------------------------------------------------
var LANES = ["left", "middle", "right"];
MAKERS.rice = function (R) {
  var L = R.level, sp = R.speed;
  R.total = 6 + Math.floor(L / 10); R.fall = Math.max(1.1, (3.4 - L * 0.0105) / sp); R.gap = Math.max(0.5, (1.6 - L * 0.0045) / sp);
  R.items = []; for (var i = 0; i < R.total; i++) R.items.push({ lane: Math.floor(R.rng() * 3), rock: L >= 40 && i > 1 && R.rng() < Math.min(0.3, 0.1 + L / 1000) });
  R.golden = R.items.filter(function (x) { return !x.rock; }).length;
  R.boat = 1; R.next = 0; R.falling = []; R.caught = 0; R.hit = 0; R.wait = 2.5; R.cols = 3;
  R.intro = "You are gathering wild rice in a canoe. Ripe rice falls on the left, in the middle, or on the right, with a note that climbs as it comes near. Move the canoe under it with the Left and Right arrows, or the buttons. " + (L >= 40 ? "A low thud is a rock in the water. Move away from it! " : "") + plural(R.golden, "bundle") + " of rice this time. Get ready!";
  function refresh() { R.prompt = "Your canoe is in the " + LANES[R.boat] + ". You have " + R.caught + " of " + R.golden + " bundles of rice."; setButtons(R, LANES.map(function (l, i) { return { id: String(i), label: (i === R.boat ? "Canoe: " : "Move ") + l }; })); }
  refresh();
  function move(to) { if (to < 0 || to > 2) return [{ sound: "bump", pan: to < 0 ? -0.9 : 0.9 }]; R.boat = to; refresh(); return [{ sound: "paddle", pan: (to - 1) * 0.8 }].concat(R.ctx.sayLanes === false ? [] : [{ say: LANES[to], urgent: true }]); }
  R.press = function (id) { return move(parseInt(id, 10)); };
  R.key = function (k) { if (k === "left") return move(R.boat - 1); if (k === "right") return move(R.boat + 1); return null; };
  R.repeat = function () { return R.prompt; };
  R.tick = function (dt) {
    var ev = [];
    if (R.wait > 0) { R.wait -= dt; if (R.wait <= 0) ev.push({ sound: "loon" }); return ev; }
    R.next -= dt;
    if (R.next <= 0 && R.items.length) {
      var it = R.items.shift(); it.t = 0; it.beeps = 0; R.falling.push(it); R.next = R.gap + R.fall * 0.55;
      ev.push({ sound: it.rock ? "thud" : "beep", pan: (it.lane - 1) * 0.9 });
      if (R.ctx.sayLanes !== false) ev.push({ say: (it.rock ? "Rock, " : "") + LANES[it.lane], urgent: false });
    }
    R.falling.forEach(function (it) { it.t += dt; if (it.t >= (it.beeps + 1) * R.fall / 4 && it.beeps < 3) { it.beeps++; ev.push({ sound: it.rock ? "thud" : "beep" + it.beeps, pan: (it.lane - 1) * 0.9 }); } });
    var landed = R.falling.filter(function (it) { return it.t >= R.fall; });
    R.falling = R.falling.filter(function (it) { return it.t < R.fall; });
    landed.forEach(function (it) {
      var pan = (it.lane - 1) * 0.9, here = it.lane === R.boat;
      if (it.rock) { if (here) { R.hit++; ev.push({ sound: "clunk", pan: pan }, { say: "Bump, a rock!", urgent: true }); } else ev.push({ sound: "splash", pan: pan }); }
      else if (here) { R.caught++; R.counts.rice = (R.counts.rice || 0) + 1; ev.push({ sound: "catch", pan: pan }); }
      else ev.push({ sound: "plop", pan: pan });
      refresh();
    });
    if (!R.items.length && !R.falling.length) {
      var score = Math.max(0, R.caught - R.hit) / R.golden, stars = score >= 0.9 ? 3 : score >= 0.75 ? 2 : 1, passed = score >= 0.6;
      ev = ev.concat(finishRound(R, passed, stars, "You gathered " + R.caught + " of " + R.golden + " bundles" + (R.hit ? ", and bumped " + plural(R.hit, "rock") : "") + ". What falls in the water will grow next year. " + (passed ? starText(stars) : "Gather more than half to pass. Try again!")));
    }
    return ev;
  };
};

// ---- 9. Drum Echo ------------------------------------------------------------------------
var PADS = [{ name: "Drum", sound: "drum0", pan: -0.75 }, { name: "Rattle", sound: "rattle", pan: -0.25 }, { name: "Flute", sound: "flute4", pan: 0.25 }, { name: "Jingles", sound: "jingle", pan: 0.75 }];
MAKERS.drum = function (R) {
  var L = R.level;
  R.len = Math.min(16, 2 + Math.floor((L - 1) / 14)); R.step = Math.max(0.42, (0.95 - L * 0.0025) / R.speed);
  R.seq = []; for (var i = 0; i < R.len; i++) R.seq.push(Math.floor(R.rng() * 4));
  R.cols = 4; R.pos = 0; R.phase = "wait"; R.waitUntil = 3.2; R.lit = -1;
  R.intro = "Four sounds: 1, drum, on the left. 2, rattle. 3, flute. 4, jingles, on the right. Listen to " + R.len + " sounds, then play them back with the keys 1 to 4, or the buttons. You have 3 tries.";
  setButtons(R, PADS.map(function (b, i) { return { id: String(i), label: (i + 1) + ". " + b.name }; }));
  R.prompt = "Listen to the " + R.len + " sounds, then play them back.";
  function listen() { R.phase = "listen"; R.pi = 0; R.nextAt = R.t + 0.8; R.prompt = "Listen."; }
  R.repeat = function () { if (R.phase === "play") { R.pos = 0; listen(); return "Listen again."; } return R.prompt; };
  R.press = function (id) {
    var k = parseInt(id, 10), b = PADS[k]; if (!b) return [];
    if (R.phase !== "play") return [{ say: "Wait for your turn.", urgent: false }];
    R.lit = k; R.litUntil = R.t + 0.3;
    if (k === R.seq[R.pos]) {
      R.pos++;
      if (R.pos < R.len) return [{ sound: b.sound, pan: b.pan }];
      var stars = R.mistakes === 0 ? 3 : R.mistakes === 1 ? 2 : 1; R.counts.drum = 1;
      return [{ sound: b.sound, pan: b.pan }].concat(finishRound(R, true, stars, "You played all " + R.len + " sounds! " + starText(stars)));
    }
    R.mistakes++;
    if (R.mistakes >= 3) return [{ sound: "wrong" }].concat(finishRound(R, false, 0, "That was the third try. The pattern was: " + R.seq.map(function (x) { return PADS[x].name; }).join(", ") + ". Try again!"));
    R.pos = 0; R.phase = "wait"; R.waitUntil = R.t + 2.2;
    return [{ sound: "wrong" }, { say: "Oops, that was " + b.name + ". Listen again. " + plural(3 - R.mistakes, "try", "tries") + " left.", urgent: true }];
  };
  R.tick = function () {
    var ev = [];
    if (R.lit >= 0 && R.t > R.litUntil) R.lit = -1;
    if (R.phase === "wait") { if (R.t >= R.waitUntil) listen(); return ev; }
    if (R.phase === "listen" && R.t >= R.nextAt) {
      if (R.pi < R.len) { var b = PADS[R.seq[R.pi]]; R.lit = R.seq[R.pi]; R.litUntil = R.t + R.step * 0.7; ev.push({ sound: b.sound, pan: b.pan }); R.pi++; R.nextAt = R.t + R.step; }
      else { R.phase = "play"; R.pos = 0; R.prompt = "Your turn! Play the " + R.len + " sounds."; ev.push({ say: "Your turn!", urgent: true }); }
    }
    return ev;
  };
};

// ---- 10. Moccasin Game --------------------------------------------------------------------
MAKERS.moccasin = function (R) {
  var L = R.level, m = L <= 60 ? 3 : L <= 140 ? 4 : 5, swaps = 1 + Math.floor((L - 1) / 18);
  R.qs = []; R.shoes = m;
  for (var i = 0; i < 3; i++) {
    var at = 1 + Math.floor(R.rng() * m), start = at, moves = [];
    for (var k = 0; k < swaps; k++) { var a = 1 + Math.floor(R.rng() * m), b = 1 + Math.floor(R.rng() * (m - 1)); if (b >= a) b++; if (k === 0 && a !== at && b !== at) a = at; moves.push([Math.min(a, b), Math.max(a, b)]); if (at === a) at = b; else if (at === b) at = a; }
    R.qs.push({ start: start, moves: moves, end: at });
  }
  R.qi = 0; R.right = 0; R.cols = m;
  R.intro = "There are " + m + " moccasins in a row. I tell you where the stone is hidden, and then which moccasins trade places. You say where the stone is at the end. 3 rounds. Get 2 right to pass.";
  function text() { var q = R.qs[R.qi]; return "Round " + (R.qi + 1) + " of 3. The stone is under moccasin " + q.start + ". " + q.moves.map(function (x) { return x[0] + " and " + x[1] + " trade places."; }).join(" ") + " Where is the stone?"; }
  function ask() { R.prompt = text(); setButtons(R, Array.from({ length: m }, function (_x, i) { return { id: String(i + 1), label: "Moccasin " + (i + 1) }; })); }
  ask(); R.startEvents = [{ say: text() }]; R.repeat = text;
  R.press = function (id) {
    var q = R.qs[R.qi], ok = parseInt(id, 10) === q.end, msg = ok ? "Yes! The stone is under moccasin " + q.end + "." : "No, the stone was under moccasin " + q.end + ".", ev = [{ sound: ok ? "right" : "wrong", pan: (q.end - 1) / (m - 1) * 1.4 - 0.7 }];
    if (ok) { R.right++; R.counts.stones = (R.counts.stones || 0) + 1; } else R.mistakes++;
    R.qi++;
    if (R.qi < 3) { ask(); ev.push({ say: msg + " " + text(), urgent: true }); return ev; }
    var passed = R.right >= 2, stars = R.right === 3 ? 3 : 2;
    return ev.concat([{ say: msg, urgent: true }], finishRound(R, passed, stars, msg + " You found the stone " + plural(R.right, "time") + " in 3 rounds. " + (passed ? starText(stars) : "You need 2 to pass. Try again!")));
  };
};

// ---- 11. Snow Snake --------------------------------------------------------------------------
MAKERS.snake = function (R) {
  var L = R.level;
  R.stepTime = Math.max(0.1, (0.26 - L * 0.0007) / R.speed); R.need = 15 + Math.floor(L / 25); R.throws = []; R.power = 0; R.dir = 1; R.phase = "ready"; R.readyAt = 9; R.cols = 1;
  R.intro = "You have 3 throws. Listen: a sound climbs higher and higher, and then falls again. Press the Space bar, or the Throw button, when it is at the very top. The closer to the top, the farther your snow snake slides. A perfect throw is 10 points. You need " + R.need + " points in 3 throws.";
  setButtons(R, [{ id: "throw", label: "Throw" }]);
  function total() { return R.throws.reduce(function (a, b) { return a + b; }, 0); }
  function show() { R.prompt = "Throw " + Math.min(3, R.throws.length + 1) + " of 3. " + total() + " of " + R.need + " points."; }
  show(); R.repeat = function () { return R.prompt + " Throw when the sound is highest."; };
  R.key = function (k) { return k === "space" ? R.press("throw") : null; };
  R.press = function () {
    if (R.phase === "ready") { R.phase = "swing"; R.power = 0; R.dir = 1; R.next = R.t + 0.5; return [{ say: "Get ready.", urgent: true }]; }
    if (R.phase !== "swing") return [];
    var p = R.power, words = p === 10 ? "Perfect!" : p >= 8 ? "A great slide!" : p >= 5 ? "A good slide." : "A short slide.";
    R.throws.push(p); show(); R.phase = "slide"; R.next = R.t + 2.6;
    var ev = [{ sound: "slide" }, { say: words + " " + plural(p, "point") + ", " + p * 60 + " feet.", urgent: true }];
    if (p === 10) R.counts.perfectThrow = (R.counts.perfectThrow || 0) + 1;
    if (R.throws.length === 3) {
      var s = total(), ok = s >= R.need, stars = s >= 28 ? 3 : s >= 24 ? 2 : 1; R.counts.snake = 1;
      return ev.concat(finishRound(R, ok, stars, words + " You have " + s + " points in 3 throws. " + (ok ? starText(stars) : "You need " + R.need + ". Try again!")));
    }
    return ev;
  };
  R.tick = function () {
    // The first swing waits for the player, or starts by itself once the rules have been read.
    if (R.phase === "ready") { if (R.t >= R.readyAt + 13) { R.phase = "swing"; R.next = R.t; } return []; }
    if (R.t < R.next) return [];
    if (R.phase === "slide") { R.phase = "swing"; R.power = 0; R.dir = 1; R.next = R.t + 0.3; return [{ say: "Throw " + (R.throws.length + 1) + ".", urgent: true }]; }
    R.next = R.t + R.stepTime; R.power += R.dir; if (R.power >= 10) R.dir = -1; if (R.power <= 0) R.dir = 1;
    return [{ sound: "pow" + R.power }];
  };
};

// ---- 12. Lacrosse Shot -------------------------------------------------------------------------
MAKERS.lacrosse = function (R) {
  var L = R.level;
  R.limit = Math.max(1.6, (5 - L * 0.016) / R.speed); R.guards = L > 60 ? 2 : 1; R.moves = 1 + Math.floor(L / 50); R.gap = Math.max(0.55, 1 - L * 0.0022);
  R.shots = 5; R.shot = 0; R.goals = 0; R.phase = "wait"; R.until = 10; R.cols = 3; R.guard = [];
  R.intro = "You have 5 shots. The goalie taps a stick on the left, in the middle, or on the right. " + (R.guards === 2 ? "A defender stamps in another spot. " : "") + (R.moves > 1 ? "They move " + plural(R.moves, "time") + ", and only the last place counts. " : "") + "After the whistle, shoot where nobody is: 1 or Left, 2 or Down, 3 or Right. Score 3 goals to pass. Press any shot to begin.";
  setButtons(R, LANES.map(function (l, i) { return { id: String(i), label: "Shoot " + l }; }));
  function show() { R.prompt = "Shot " + Math.min(5, R.shot + 1) + " of 5. " + plural(R.goals, "goal") + "."; } show();
  R.repeat = function () { return R.prompt + (R.phase === "shoot" ? " Shoot now!" : ""); };
  function setUp() { R.phase = "setup"; R.moved = 0; R.until = R.t + 0.7; }
  function end(good, words, lane) {
    var ev = [{ sound: good ? "goal" : "block", pan: (lane - 1) * 0.8 }, { say: words, urgent: true }];
    if (good) { R.goals++; R.counts.goals = (R.counts.goals || 0) + 1; } else R.mistakes++;
    R.shot++; show();
    if (R.shot < R.shots) { R.phase = "wait"; R.until = R.t + 1.8; return ev; }
    var stars = R.goals === 5 ? 3 : R.goals === 4 ? 2 : 1, ok = R.goals >= 3;
    return ev.concat(finishRound(R, ok, stars, words + " You scored " + plural(R.goals, "goal") + " in 5 shots. " + (ok ? starText(stars) : "You need 3 to pass. Try again!")));
  }
  R.press = function (id) {
    var lane = parseInt(id, 10);
    if (R.phase === "wait" && R.shot === 0) { setUp(); return []; }
    if (R.phase !== "shoot") return [{ say: "Wait for the whistle.", urgent: false }];
    var blocked = R.guard.indexOf(lane) >= 0;
    return end(!blocked, blocked ? "Blocked!" : "Goal!", lane);
  };
  R.key = function (k) { return k === "left" ? R.press("0") : k === "down" || k === "up" ? R.press("1") : k === "right" ? R.press("2") : null; };
  R.tick = function () {
    if (R.phase === "wait") { if (R.t >= R.until + (R.shot === 0 ? 14 : 0)) setUp(); return []; }
    if (R.t < R.until) return [];
    if (R.phase === "setup") {
      if (R.moved < R.moves) {
        R.moved++; R.guard = shuffle([0, 1, 2], R.rng).slice(0, R.guards); R.until = R.t + R.gap;
        var ev = [{ sound: "goalie", pan: (R.guard[0] - 1) * 0.95 }]; if (R.guards === 2) ev.push({ sound: "stamp", pan: (R.guard[1] - 1) * 0.95 });
        if (R.ctx.sayLanes !== false) ev.push({ say: R.guard.map(function (g) { return LANES[g]; }).join(" and "), urgent: true });
        return ev;
      }
      R.phase = "shoot"; R.until = R.t + R.limit; return [{ sound: "whistle" }];
    }
    return end(false, "Too slow!", 1);
  };
};

// ---- Saving progress ----------------------------------------------------------------------
var STAT_NAMES = ["levels", "rounds", "trivia", "truth", "riddles", "lands", "testRight", "matches", "words", "count", "rice", "drum", "stones", "snake", "perfectThrow", "goals", "perfect", "questsDone", "daysAll", "story", "topic", "cook", "music", "test"];
function newSave() {
  var g = {}, st = {}; GAMES.forEach(function (x) { g[x.id] = { unlocked: 1, stars: {}, played: 0 }; }); STAT_NAMES.forEach(function (n) { st[n] = 0; });
  return { v: 1, games: g, achievements: [], beads: 0, stats: st, daily: null, streak: 0, bestStreak: 0, lastAllDay: "", storiesRead: [], favorites: [], lastStory: "", marks: {}, topicsRead: [], cooked: [], heard: [], instruments: [], songs: [], remedies: [], chiefs: [], animals: [], earRight: 0, tests: {} };
}
function fixSave(s) {
  var base = newSave(), k;
  if (!s || typeof s !== "object") return base;
  for (k in base) if (!(k in s) || (base[k] && (typeof s[k] !== typeof base[k] || Array.isArray(s[k]) !== Array.isArray(base[k])))) s[k] = base[k];
  GAMES.forEach(function (x) { var g = s.games[x.id]; if (!g) s.games[x.id] = base.games[x.id]; else { g.unlocked = Math.max(1, Math.min(LEVELS, g.unlocked | 0)); g.stars = g.stars || {}; g.played = g.played | 0; } });
  for (k in base.stats) if (typeof s.stats[k] !== "number") s.stats[k] = 0;
  return s;
}
function gameStars(save, id) { var st = save.games[id].stars, n = 0; for (var k in st) n += st[k]; return n; }
function totalStars(save) { return GAMES.reduce(function (s, g) { return s + gameStars(save, g.id); }, 0); }
function levelsDone(save, id) { return Object.keys(save.games[id].stars).length; }
function totalLevels(save) { return GAMES.reduce(function (s, g) { return s + levelsDone(save, g.id); }, 0); }
function testsPassed(save) { return TESTS.filter(function (t) { return save.tests[t.id] >= 70; }).length; }

// ---- Daily quests ---------------------------------------------------------------------------
// Each day has three small ones: one for playing, one for a game of the day, and one for learning.
function questsFor(date) {
  var rng = makeRng(hashText("quests" + date)), g = pick(GAMES, rng);
  var a = pick([["Finish a level in any game", "levels", 1], ["Finish 2 levels in any game", "levels", 2], ["Earn a star", "stars", 1], ["Earn 2 stars", "stars", 2], ["Play any game", "games", 1]], rng);
  var c = pick([["Read a story to the end", "story", 1], ["Read a topic in the culture library", "topic", 1], ["Finish a cooking lesson", "cook", 1], ["Hear a music lesson", "music", 1]], rng);
  return [a, ["Finish a level of " + g.name, "game_" + g.id, 1], c].map(function (x) { return { text: x[0], stat: x[1], target: x[2], have: 0, done: false }; });
}
function dailyQuests(save, date) {
  date = date || todayString();
  // Harder quests from before 1.5.1 are changed for easy ones, if nobody began them.
  var old = save.daily && !save.daily.easy && save.daily.quests.every(function (q) { return !q.have && !q.done; });
  if (!save.daily || save.daily.date !== date || old) save.daily = { date: date, easy: true, quests: questsFor(date), games: {}, allDone: false };
  return save.daily;
}
function questLine(g, i) { return (i + 1) + ". " + g.text + ": " + (g.done ? "done!" : Math.min(g.have, g.target) + " of " + g.target + " so far."); }

// ---- Achievements --------------------------------------------------------------------------
var ACHIEVEMENTS = (function () {
  var st = function (k, n) { return function (s) { return s.stats[k] >= n; }; };
  var a = [
    ["first", "First Step", "Finish your first level", st("levels", 1)], ["lv10", "On the Path", "Finish 10 levels", st("levels", 10)], ["lv50", "Steady Walker", "Finish 50 levels", st("levels", 50)], ["lv100", "Long Road", "Finish 100 levels", st("levels", 100)], ["lv500", "Far Traveler", "Finish 500 levels", st("levels", 500)],
    ["all", "Every Trail", "Finish all " + LEVELS * GAMES.length + " levels", function (s) { return totalLevels(s) >= LEVELS * GAMES.length; }],
    ["st25", "Evening Stars", "Collect 25 stars", function (s) { return totalStars(s) >= 25; }], ["st100", "Bright Night", "Collect 100 stars", function (s) { return totalStars(s) >= 100; }], ["st500", "Milky Way", "Collect 500 stars", function (s) { return totalStars(s) >= 500; }], ["st1000", "Sky Full of Stars", "Collect 1000 stars", function (s) { return totalStars(s) >= 1000; }],
    ["tryall", "Try Everything", "Play all twelve games", function (s) { return GAMES.every(function (g) { return s.games[g.id].played > 0; }); }],
    ["quest1", "Quest Finisher", "Finish all three daily quests in one day", st("daysAll", 1)], ["streak3", "Three Good Days", "Finish the daily quests 3 days in a row", function (s) { return s.bestStreak >= 3; }], ["streak7", "One Good Week", "Finish the daily quests 7 days in a row", function (s) { return s.bestStreak >= 7; }], ["streak30", "One Whole Moon", "Finish the daily quests 30 days in a row", function (s) { return s.bestStreak >= 30; }],
    ["story1", "Good Listener", "Read a story to the end", function (s) { return s.storiesRead.length >= 1; }], ["story10", "Winter Evenings", "Read 10 stories", function (s) { return s.storiesRead.length >= 10; }], ["storyall", "Keeper of Stories", "Read all " + STORIES.length + " stories", function (s) { return s.storiesRead.length >= STORIES.length; }],
    ["story50", "Fifty Evenings", "Read 50 stories", function (s) { return s.storiesRead.length >= 50; }], ["history10", "Remembering", "Read 10 stories from the history shelf", function (s) { return s.storiesRead.filter(function (id) { return STORY[id] && STORY[id].shelf === "history"; }).length >= 10; }],
    ["topicall", "Library Reader", "Read every topic in the culture library", function (s) { return s.topicsRead.length >= TOPICS.length; }],
    ["cook1", "First Meal", "Finish a cooking lesson", function (s) { return s.cooked.length >= 1; }], ["cook5", "Good Cook", "Finish 5 different cooking lessons", function (s) { return s.cooked.length >= 5; }], ["cookall", "Feast Maker", "Finish every cooking lesson", function (s) { return s.cooked.length >= RECIPES.length; }],
    ["musicall", "Open Ears", "Hear every music lesson", function (s) { return s.heard.length >= MUSIC_LESSONS.length; }],
    ["kids10", "Story Circle", "Read 10 stories from the children's shelf", function (s) { return s.storiesRead.filter(function (id) { return STORY[id] && STORY[id].shelf === "children"; }).length >= 10; }],
    ["songsall", "Songs Remembered", "Open every song from long ago", function (s) { return s.songs.length >= OLD_SONGS.length; }],
    ["install", "Many Voices", "Hear every instrument", function (s) { return s.instruments.length >= INSTRUMENTS.length; }], ["ear10", "Sharp Ears", "Name 10 instruments by their sound", function (s) { return s.earRight >= 10; }],
    ["herb3", "Tea Maker", "Finish 3 herbal recipes", function (s) { return RECIPES.filter(function (r) { return r.herb && s.cooked.indexOf(r.id) >= 0; }).length >= 3; }], ["remedyall", "Plant Student", "Read about every plant remedy", function (s) { return s.remedies.length >= REMEDIES.length; }],
    ["chiefsall", "Learning from Leaders", "Read about every famous chief", function (s) { return s.chiefs.length >= CHIEFS.length; }], ["animalsall", "All Our Relatives", "Read the meanings of every animal", function (s) { return s.animals.length >= ANIMALS.length; }],
    ["test1", "Test Passed", "Pass a test", function (s) { return testsPassed(s) >= 1; }], ["testall", "Graduate", "Pass all ten tests", function (s) { return testsPassed(s) >= TESTS.length; }], ["perfect", "Five for Five", "Get every question right in a quiz level", st("perfect", 1)],
    ["rice100", "Full Canoe", "Gather 100 bundles of rice", st("rice", 100)], ["words50", "Good Speller", "Spell 50 words", st("words", 50)], ["pairs100", "Pair Finder", "Find 100 matching pairs", st("matches", 100)], ["goals50", "Sharp Shooter", "Score 50 lacrosse goals", st("goals", 50)], ["perfthrow", "Straight Down the Track", "Make a perfect snow snake throw", st("perfectThrow", 1)],
    ["beads100", "String of Beads", "Collect 100 beads", function (s) { return s.beads >= 100; }]
  ];
  GAMES.forEach(function (g) {
    [[25, "Beginner"], [100, "Expert"], [200, "Master"]].forEach(function (x) { a.push([g.id + x[0], g.name + " " + x[1], "Finish " + x[0] + " levels of " + g.name, function (s) { return levelsDone(s, g.id) >= x[0]; }]); });
  });
  return a.map(function (x) { return { id: x[0], name: x[1], about: x[2], check: x[3] }; });
})();

// Adds to the numbers, the quests and the achievements. add: { stat: how many }. Returns { messages, newAchievements, questsDone }.
function progress(save, add, game) {
  var out = { messages: [], newAchievements: [], questsDone: [], unlocked: false }, d = dailyQuests(save), k;
  for (k in add) if (k in save.stats) save.stats[k] += add[k];
  if (game) { d.games[game] = 1; }
  d.quests.forEach(function (q) {
    if (q.done) return;
    if (q.stat === "games") q.have = Object.keys(d.games).length; else q.have += add[q.stat] || 0;
    if (q.have >= q.target) { q.done = true; save.beads += 10; save.stats.questsDone++; out.questsDone.push(q.text); out.messages.push("Daily quest done: " + q.text + "! You get 10 beads."); }
  });
  if (!d.allDone && d.quests.every(function (x) { return x.done; })) {
    d.allDone = true; save.beads += 20; save.stats.daysAll++;
    save.streak = save.lastAllDay === dayBefore(d.date) ? save.streak + 1 : 1; save.lastAllDay = d.date; save.bestStreak = Math.max(save.bestStreak, save.streak);
    out.messages.push("All three daily quests are done! 20 more beads. Your streak is " + plural(save.streak, "day") + ".");
  }
  ACHIEVEMENTS.forEach(function (a) { if (save.achievements.indexOf(a.id) < 0 && a.check(save)) { save.achievements.push(a.id); out.newAchievements.push(a); out.messages.push("New achievement: " + a.name + ". " + a.about + "!"); } });
  return out;
}
// Called when a round ends.
function recordResult(save, R) {
  if (!save) return { messages: [], newAchievements: [], questsDone: [], unlocked: false };
  var add = { rounds: 1 }, k, unlocked = false;
  for (k in R.counts) add[k] = R.counts[k];
  if (R.game === "test") { add.test = 1; save.tests[R.level] = Math.max(save.tests[R.level] || 0, R.percent); return progress(save, add); }
  var g = save.games[R.game]; g.played++;
  if (R.passed) {
    g.stars[R.level] = Math.max(g.stars[R.level] || 0, R.stars); add.levels = 1; add.stars = R.stars; add["game_" + R.game] = 1;
    if (R.level === g.unlocked && R.level < LEVELS) { g.unlocked++; unlocked = true; }
  }
  var out = progress(save, add, R.game); out.unlocked = unlocked; return out;
}
