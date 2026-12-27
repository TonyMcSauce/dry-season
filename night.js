/* Dry Season night: the session as a list of rounds.
 * A round is some drinks with a start and an end. A live round has end null and
 * follows the clock. This file decides where a new round belongs, merges and
 * archives rounds, and hands the model what it needs. Pure functions throughout:
 * every change returns new objects. Works in the browser (window.DryNight) and
 * in Node (module.exports) so it can be tested.
 */
(function (root) {
  'use strict';

  const M = typeof module !== 'undefined' && module.exports ? require('./model.js') : root.DryModel;

  let seq = 0;
  const newId = () => 'r' + Date.now().toString(36) + (seq++).toString(36);

  /** Old saves had one window { start, end, still, drinks }; v5 has rounds. */
  function migrate(s) {
    if (s && s.v === 5 && Array.isArray(s.rounds)) return s;
    const old = s || {};
    const drinks = Array.isArray(old.drinks) ? old.drinks : [];
    return {
      v: 5,
      rounds: drinks.length ? [{ id: newId(), start: old.start, end: old.still ? null : Math.max(old.start, old.end), drinks, late: false }] : [],
      fed: !!old.fed,
      driveAt: old.driveAt || null,
      water: old.water || null
    };
  }

  const endOf = (r, now) => (r.end == null ? now : r.end);

  /** Options for M.simulate. The live round counts up to now. */
  function simOpts(session, profile, now) {
    return {
      rounds: session.rounds.map((r) => ({ start: r.start, end: Math.max(r.start, endOf(r, now)), drinks: r.drinks, live: r.end == null })),
      kg: profile.kg, sex: profile.sex, beta: profile.beta, fed: !!session.fed
    };
  }

  const liveRound = (session) => session.rounds.find((r) => r.end == null) || null;

  /** The drink to repeat: last of the live round, else of the round that ended last. */
  function lastDrink(session) {
    const r = liveRound(session) || session.rounds.reduce((a, x) => (!a || x.end >= a.end ? x : a), null);
    if (!r || !r.drinks.length) return null;
    return r.drinks.reduce((a, d, i) => ((d.at || 0) >= (a.at || 0) ? d : a), r.drinks[0]);
  }

  const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

  /** Simulate some rounds with this session's food setting. */
  function simRounds(rounds, session, profile, now) {
    return M.simulate(simOpts({ rounds, fed: session.fed }, profile, now));
  }

  /** When these rounds are fully clear (or simply over, if they hold no alcohol). */
  const clearOf = (sim, rounds, now) => (sim.G > 0 ? sim.clear : rounds.reduce((a, r) => Math.max(a, endOf(r, now)), 0));

  /**
   * Where a new round belongs. cand = { start, end (null = live), drinks }.
   * Rules, in order (see the late logging design):
   * 1. its alcohol overlaps tonight's in time          -> continue
   * 2. it is still in your system now                  -> fresh (or continue on an empty night)
   * 3. it started on an earlier calendar day           -> history
   * 4. tonight is empty                                -> continue
   * 5. it started after tonight cleared                -> fresh
   * 6. an earlier, separate session today              -> history
   * The new round is judged together with any past night its alcohol runs into (recall).
   */
  function place(session, profile, cand, now, history) {
    const cRound = { start: cand.start, end: cand.end, drinks: cand.drinks };
    const simmed = (rounds) => {
      const sim = simRounds(rounds, session, profile, now);
      return { rounds, sim, start: Math.min.apply(null, rounds.map((r) => r.start)), clear: clearOf(sim, rounds, now) };
    };
    const touches = (a, b) => a.clear > b.start && b.clear > a.start;
    const tonight = session.rounds.length ? simmed(session.rounds) : null;

    // Everything whose alcohol runs into the new round is one night, judged together: tonight's tab, and
    // nights already in History (they looked clear on their own). A drink being had now never reaches back
    // into History: there, a new night you started on purpose counts from zero.
    let group = simmed([cRound]), joined = false;
    const recall = [], pool = cand.late === false ? [] : pastNights(session, history);
    for (let more = true; more;) {
      more = false;
      if (tonight && !joined && touches(tonight, group)) {
        joined = more = true;
        group = simmed(group.rounds.concat(session.rounds));
      }
      for (const h of pool) {
        if (recall.includes(h.entry) || !touches(h, group)) continue;
        recall.push(h.entry); more = true;
        group = simmed(group.rounds.concat(h.entry.rounds));
      }
    }

    const others = group.rounds.filter((r) => r !== cRound);
    const cEnd = endOf(cand, now);
    let overlap = null;
    for (const r of others) {
      const from = Math.max(r.start, cand.start), to = Math.min(endOf(r, now), cEnd);
      if (to > from) { overlap = { roundId: r.id, from, to }; break; }
    }
    const carried = others.length ? M.bacAt(simRounds(others, session, profile, now), cand.start) : 0;
    const out = (action) => ({ action, carried, overlap, recall });

    if (joined) return out('continue');
    if (group.clear > now) return out(tonight ? 'fresh' : 'continue');
    if (dayStart(cand.start) < dayStart(now)) return out('history');
    if (!tonight) return out('continue');
    return out(cand.start >= tonight.clear ? 'fresh' : 'history');
  }

  /**
   * Past nights that still have their rounds, each with the stretch it had alcohol on board. A night also on
   * tonight's tab (saved, then carried on) is left out. One the model could not finish has no clear time, so
   * it counts for four days after its last drink.
   */
  function pastNights(session, history) {
    const here = new Set(session.rounds.map((r) => r.id));
    return (history || []).filter((h) => h && Array.isArray(h.rounds) && h.rounds.length && !h.rounds.some((r) => here.has(r.id)))
      .map((h) => ({ entry: h, start: h.start,
        clear: Number.isFinite(h.clear) ? h.clear : Math.max.apply(null, h.rounds.map((r) => r.end || r.start)) + 96 * 3600000 }));
  }

  const HISTORY_MAX = 20;
  const keyOf = (d) => d.name + '|' + d.ml + '|' + d.abv + '|' + d.share;
  const byStart = (a, b) => a.start - b.start;
  const copyDrinks = (drinks) => drinks.map((d) => Object.assign({}, d));
  const withSession = (state, patch) => Object.assign({}, state, { session: Object.assign({}, state.session, patch) });

  /** The latest moment we know someone was drinking in these rounds, or null. */
  function lastKnown(rounds) {
    const at = rounds.reduce((m, r) => Math.max(m, r.lastAt || 0, r.end || 0, ...r.drinks.map((d) => d.at || 0)), 0);
    return at || null;
  }

  /** One round covering both windows. Each drink keeps the larger count; none is dropped. */
  function mergeRounds(a, b) {
    const drinks = copyDrinks(a.drinks);
    for (const d of b.drinks) {
      const same = drinks.find((x) => keyOf(x) === keyOf(d));
      if (same) same.qty = Math.max(same.qty, d.qty);
      else drinks.push(Object.assign({}, d));
    }
    return {
      id: a.id, start: Math.min(a.start, b.start),
      end: a.end == null || b.end == null ? null : Math.max(a.end, b.end),
      drinks, late: !!(a.late && b.late),
      lastAt: lastKnown([a, b])
    };
  }

  /** A History entry for these rounds: the old summary plus the rounds themselves. */
  function summarize(session, profile, now) {
    const rounds = session.rounds.map((r) => Object.assign({}, r, { end: endOf(r, now), drinks: copyDrinks(r.drinks) }));
    const sim = simRounds(rounds, session, profile, now);
    return {
      // An incomplete night keeps clear as Infinity in memory and saves as null: unknown, never cleared.
      start: sim.start, clear: clearOf(sim, rounds, now), complete: sim.complete !== false, G: sim.G, peak: sim.peak,
      count: rounds.reduce((a, r) => a + r.drinks.reduce((b, d) => b + d.qty, 0), 0),
      rounds, fed: !!session.fed
    };
  }

  /**
   * Which model the History numbers were worked out with. Raise it when a change to the model changes
   * past nights, and the app recomputes them once. 2: 6.1.7 followed long nights past 96 hours, and
   * 6.1.8 stopped taking 10% off a night with food.
   */
  const HISTORY_REV = 2;

  /**
   * Saved nights worked out again with the current model. A night that kept its rounds gets new numbers
   * (start, clear, peak, grams, count); one saved before rounds existed is left exactly as it was.
   * Uses the profile you have now, since older entries did not save the body they were worked out for.
   */
  function recheckHistory(history, profile) {
    return (Array.isArray(history) ? history : []).map((h) => {
      if (!h || !Array.isArray(h.rounds) || !h.rounds.length) return h;
      const at = h.rounds.reduce((a, r) => Math.max(a, r.end == null ? r.start : r.end), 0);
      const fresh = summarize({ rounds: h.rounds, fed: !!h.fed }, profile, at);
      return fresh.G > 0 ? Object.assign({}, h, fresh) : h;
    });
  }

  /** The same night: one they share a round with. Nights saved before rounds existed go by their start. */
  function sameNight(a, b) {
    const ra = a.rounds || [], rb = b.rounds || [];
    if (!ra.length || !rb.length) return a.start === b.start;
    return ra.some((x) => rb.some((y) => x.id === y.id));
  }

  /** Add a night to History. A night already there is replaced, never listed twice, even if its times were edited since. */
  const pushHistory = (history, entry) => (history || []).filter((h) => !sameNight(h, entry)).concat([entry]).slice(-HISTORY_MAX);

  /** True when this night is in History exactly as it stands now. */
  const isSaved = (history, entry) => (history || []).some((h) => sameNight(h, entry) && h.start === entry.start
    && h.count === entry.count && !!h.fed === !!entry.fed && Math.abs(h.G - entry.G) < 0.01
    && (h.clear === entry.clear || Math.abs(h.clear - entry.clear) < 60000 || (!Number.isFinite(h.clear) && !Number.isFinite(entry.clear)) || h.clear == null));
  const emptyNight = (rounds) => ({ v: 5, rounds, fed: false, driveAt: null, water: null });

  /**
   * Add a round where it belongs. choice ('same' | 'extra') answers an overlap
   * with a round already on tonight's tab; without one an overlap throws.
   */
  function addRound(state, cand, now, choice) {
    const p = place(state.session, state.profile, cand, now, state.history);
    const round = { id: newId(), start: cand.start, end: cand.end == null ? null : cand.end,
      drinks: copyDrinks(cand.drinks), late: cand.late !== false };
    const outcome = { action: p.action, carried: p.carried, archived: false, recalled: p.recall.length };
    if (p.overlap && !choice) throw new Error('overlap choice needed');

    // Past nights that belong with this round come out of History and go wherever it goes.
    const back = p.recall.reduce((a, h) => a.concat(h.rounds), []);
    const past = (state.history || []).filter((h) => !p.recall.includes(h));
    const ate = p.recall.some((h) => h.fed);
    const withRound = (rounds) => (p.overlap && choice === 'same'
      ? rounds.map((r) => (r.id === p.overlap.roundId ? mergeRounds(r, round) : r)) : rounds.concat([round])).slice().sort(byStart);

    if (p.action === 'history') {
      const entry = summarize({ rounds: withRound(back), fed: state.session.fed || ate }, state.profile, now);
      return { state: Object.assign({}, state, { history: pushHistory(past, entry) }), outcome };
    }
    if (p.action === 'fresh') {
      outcome.archived = state.session.rounds.length > 0;
      const history = outcome.archived ? pushHistory(past, summarize(state.session, state.profile, now)) : past;
      // What was set for the time ahead belongs to the new night: a drive still to come, and a meal ticked after the old one cleared.
      const was = state.session, cleared = outcome.archived ? summarize(was, state.profile, now).clear : 0;
      const session = Object.assign(emptyNight(withRound(back)), {
        fed: ate || (!!was.fed && (was.fedAt || 0) > cleared), driveAt: was.driveAt > now ? was.driveAt : null });
      return { state: Object.assign({}, state, { session, history }), outcome };
    }
    const next = withSession(state, { rounds: withRound(state.session.rounds.concat(back)), fed: !!state.session.fed || ate });
    return { state: back.length ? Object.assign({}, next, { history: past }) : next, outcome };
  }

  const MIN = 60000, HOUR = 3600000;
  /** "Right after your last round" is offered when that round ended this recently. */
  const AFTER_WINDOW = 3 * HOUR;
  /** Catch up asks after this long without a log. */
  const CATCHUP_GAP = 30 * MIN;

  /** The finished round that ended last, or null. */
  function lastFinished(session) {
    return session.rounds.filter((r) => r.end != null).reduce((a, r) => (!a || r.end > a.end ? r : a), null);
  }

  /**
   * Start options for a drink that opens a new round. after is the time to offer as
   * "Right after your last round" (null when there is none recent enough); start is
   * the default choice.
   */
  function startChoices(session, now) {
    if (liveRound(session)) return { after: null, start: null };
    const last = lastFinished(session);
    const after = last && last.end <= now && now - last.end <= AFTER_WINDOW ? last.end : null;
    return { after, start: after != null ? after : now };
  }

  /** The finished round a new round starting at start would fall inside, or null. */
  function startClash(session, start, now) {
    if (liveRound(session)) return null;
    const last = lastFinished(session);
    return last && start < last.end && start <= now ? last : null;
  }

  const stamp = (state, now, patch) => withSession(state, Object.assign({ loggedAt: now }, patch || {}));

  /**
   * A drink being had now. It joins the live round; with none, a new live round
   * starts at opts.startAt (default now, never in the future) and is placed.
   * A start inside the last round needs opts.choice: 'same' reopens that round,
   * 'after' starts right after it.
   */
  function addLiveDrink(state, drink, now, opts) {
    opts = opts || {};
    state = settle(state, now);
    const live = liveRound(state.session);
    const one = Object.assign({ qty: 1, share: 1 }, drink);
    one.at = now;
    if (live) {
      // Same drink as one already in this round: count it there, never a second row.
      const drinks = copyDrinks(live.drinks), same = drinks.find((d) => keyOf(d) === keyOf(one));
      if (same) { same.qty += one.qty; same.at = now; } else drinks.push(one);
      const rounds = state.session.rounds.map((r) => (r === live ? Object.assign({}, r, { drinks, lastAt: now }) : r));
      return { state: stamp(state, now, { rounds }), outcome: { action: 'continue', carried: 0, archived: false } };
    }
    let start = Math.min(opts.startAt == null ? now : opts.startAt, now);
    const clash = startClash(state.session, start, now);
    if (clash) {
      if (!opts.choice) throw new Error('start choice needed');
      if (opts.choice === 'same') {
        // Same drink as one already in that round: count it on its row, never a second row.
        const drinks = copyDrinks(clash.drinks), same = drinks.find((d) => keyOf(d) === keyOf(one));
        if (same) { same.qty += one.qty; same.at = now; } else drinks.push(one);
        const rounds = state.session.rounds.map((r) => (r === clash
          ? Object.assign({}, r, { start: Math.min(r.start, start), end: null, drinks, lastAt: now }) : r)).sort(byStart);
        return { state: stamp(state, now, { rounds }), outcome: { action: 'continue', carried: 0, archived: false } };
      }
      start = clash.end;
    }
    const r = addRound(state, { start, end: null, drinks: [one], late: false }, now, 'extra');
    const rounds = r.state.session.rounds.map((x) => (x.end == null ? Object.assign({}, x, { lastAt: now }) : x));
    return { state: stamp(r.state, now, { rounds }), outcome: r.outcome };
  }

  /**
   * The last n different drinks you had, most recent first: the ones to offer
   * as one tap repeats. Each comes without a count.
   */
  function recentDrinks(session, n) {
    const rounds = session.rounds.slice().sort((a, b) => (b.end == null ? Infinity : b.end) - (a.end == null ? Infinity : a.end));
    const out = [], seen = new Set();
    for (const r of rounds) {
      const ds = r.drinks.map((d, i) => ({ d, i })).sort((a, b) => ((b.d.at || 0) - (a.d.at || 0)) || (b.i - a.i));
      for (const { d } of ds) {
        const k = keyOf(d);
        if (seen.has(k)) continue;
        seen.add(k);
        const c = Object.assign({}, d); delete c.qty; delete c.at;
        out.push(c);
        if (out.length >= n) return out;
      }
    }
    return out;
  }

  /** One fewer of a drink in a round; the row goes at zero, the round when it is empty. */
  function lessOf(state, roundId, key) {
    const r = state.session.rounds.find((x) => x.id === roundId);
    if (!r) return state;
    const drinks = copyDrinks(r.drinks).map((d) => (keyOf(d) === key ? Object.assign(d, { qty: d.qty - 1 }) : d)).filter((d) => d.qty > 0);
    return drinks.length ? editRound(state, roundId, { drinks }) : removeRound(state, roundId);
  }

  // The stash: drinks you have on hand but have not opened yet. It is stock, not part of one night, so it
  // is a list of { id, drink, left } on the state itself (most recently added last) and it survives
  // finishing a night. Opening one logs it and counts it down; buying more adds to it.

  const stashOf = (state) => (Array.isArray(state.stash) ? state.stash : []);
  const stashCount = (state) => stashOf(state).reduce((a, r) => a + r.left, 0);
  const latestStash = (state) => { const l = stashOf(state); return l.length ? l[l.length - 1] : null; };
  const stashKey = (d) => keyOf(Object.assign({ qty: 1, share: 1 }, d));
  const withStash = (state, stash) => Object.assign({}, state, { stash });
  const bareDrink = (d) => { const c = Object.assign({ share: 1 }, d); delete c.qty; return c; };

  /** Old saves kept one stash inside the night as { drink, total, opened }; this turns either shape into the list. */
  function migrateStash(raw, oldSessionStash) {
    const rows = (Array.isArray(raw) ? raw : [])
      .filter((r) => r && r.drink && r.left > 0)
      .map((r) => ({ id: r.id || newId(), drink: bareDrink(r.drink), left: Math.floor(r.left) }));
    if (rows.length) return rows;
    const o = oldSessionStash;
    if (o && o.drink && o.total > (o.opened || 0)) return [{ id: newId(), drink: bareDrink(o.drink), left: o.total - (o.opened || 0) }];
    return [];
  }

  /** n more of a drink on hand. The same drink adds to its row; a new one starts a row. Either way it becomes the latest. */
  function stashAdd(state, drink, n) {
    n = Math.floor(n);
    if (!(n > 0)) return state;
    const d = bareDrink(drink), rows = stashOf(state).slice();
    const i = rows.findIndex((r) => stashKey(r.drink) === stashKey(d));
    if (i >= 0) { const row = Object.assign({}, rows[i], { left: rows[i].left + n }); rows.splice(i, 1); rows.push(row); }
    else rows.push({ id: newId(), drink: d, left: n });
    return withStash(state, rows);
  }

  /** Set how many are left of one row. Zero takes it off the list. */
  function stashSet(state, id, left) {
    left = Math.max(0, Math.floor(left));
    const rows = stashOf(state).map((r) => (r.id === id ? Object.assign({}, r, { left }) : r)).filter((r) => r.left > 0);
    return withStash(state, rows);
  }

  const stashRemove = (state, id) => withStash(state, stashOf(state).filter((r) => r.id !== id));
  const clearStash = (state) => withStash(state, []);

  /** Count n opened from a row (the latest by default); the row goes away at zero. */
  function useStash(state, n, id) {
    const row = id ? stashOf(state).find((r) => r.id === id) : latestStash(state);
    if (!row) return { state, done: false };
    const left = row.left - n;
    if (left <= 0) return { state: stashRemove(state, row.id), done: true };
    return { state: stashSet(state, row.id, left), done: false };
  }

  /** Open the next drink from a row (the most recent by default), now. */
  function openStash(state, now, id) {
    const row = id ? stashOf(state).find((r) => r.id === id) : latestStash(state);
    if (!row) return { state, outcome: null };
    const r = addLiveDrink(state, Object.assign({ qty: 1 }, row.drink), now, { startAt: now, choice: 'after' });
    const u = useStash(r.state, 1, row.id);
    return { state: u.state, outcome: Object.assign({}, r.outcome, { stashDone: u.done, stashDrink: row.drink }) };
  }

  // Catch up: one question when you come back after a while.

  const CATCHUP_MAX = 12 * 60 * MIN;   // after this long it is a new night, not a gap in this one

  function catchUpDue(state, now) {
    const session = state.session, live = liveRound(session);
    if (!live && stashCount(state) <= 0) return false;
    // Tapping Finished drinking ends the night on purpose; stock bought or left after that is not a question about tonight.
    if (!live && (session.closedAt || 0) >= Math.max(session.loggedAt || 0, session.askedAt || 0)) return false;
    // Only when we know when you last logged; older saves stay quiet.
    const last = Math.max(session.loggedAt || 0, session.askedAt || 0, live ? (live.lastAt || 0) : 0);
    if (!(last > 0) || now - last < CATCHUP_GAP) return false;
    // Stock that has sat in the fridge since another day is not a question about tonight.
    return live ? true : now - last <= CATCHUP_MAX;
  }

  /** What catch up counts: the latest stash row, else the last drink logged (with no limit on how many). */
  function catchUpSource(state) {
    const row = latestStash(state);
    if (row) return { drink: row.drink, id: row.id, max: row.left };
    const d = lastDrink(state.session);
    if (!d) return null;
    const c = Object.assign({}, d); delete c.qty;
    return { drink: c, id: null, max: 24 };
  }
  const catchUpDrink = (state) => { const src = catchUpSource(state); return src ? src.drink : null; };

  /**
   * n drinks opened since the last log. They join the live round, or start a round
   * right after the last one, so they spread across the gap. n = 0 just records
   * that we asked.
   */
  function catchUp(state, n, now) {
    const src = catchUpSource(state);
    if (!(n > 0) || !src) return { state: withSession(state, { askedAt: now }), outcome: null };
    n = src.id ? Math.min(n, src.max) : n;   // never more than the stash row holds
    const last = lastFinished(state.session);
    const startAt = last ? last.end : (state.session.loggedAt || now);
    const r = addLiveDrink(state, Object.assign({}, src.drink, { qty: n }), now, { startAt, choice: 'after' });
    const u = src.id ? useStash(r.state, n, src.id) : { state: r.state, done: false };
    return { state: withSession(u.state, { askedAt: now }), outcome: Object.assign({}, r.outcome, { stashDone: u.done }) };
  }

  /**
   * Move a round's start or end by deltaMs, inside the room it has (see editRoom). The start stays no later
   * than its own end; the end stays after its own start, never past now.
   */
  function nudgeRound(state, id, edge, deltaMs, now) {
    const r = state.session.rounds.find((x) => x.id === id);
    if (!r) return state;
    const { lo, hi: last } = editRoom(state.session, id, now);
    let patch;
    if (edge === 'start') {
      const hi = Math.min(endOf(r, now), now);
      patch = { start: Math.max(lo, Math.min(hi, r.start + deltaMs)) };
    } else {
      if (r.end == null) return state;
      patch = { end: Math.max(r.start, Math.min(last, now, r.end + deltaMs)) };
    }
    return editRound(state, id, patch);
  }

  /**
   * A live round nobody finished: once everything drunk up to its last drink has
   * cleared, it is over, so end it at that last drink. Rounds without a known last
   * drink (older saves) are left running, the safe side.
   */
  function settle(state, now) {
    const live = liveRound(state.session);
    const last = live && lastKnown([live]);
    if (!last || last >= now) return state;
    const rounds = state.session.rounds.map((r) => (r === live ? Object.assign({}, r, { end: Math.max(r.start, last) }) : r));
    const sim = simRounds(rounds, state.session, state.profile, now);
    if (clearOf(sim, rounds, now) > now) return state;
    return withSession(state, { rounds });
  }

  /** The live round stops now. The stash stays: it is still in the fridge. */
  function finishLive(state, now) {
    return withSession(state, { closedAt: now, rounds: state.session.rounds.map((r) => (r.end == null ? Object.assign({}, r, { end: now }) : r)) });
  }

  /**
   * The time a round can take when it is edited: from the end of the round before
   * to the start of the round after (or now), so an edit never runs over another
   * round and counts its drinks twice. A round that already shares time with this
   * one (extra drinks logged on purpose) is left out: that overlap was a choice.
   */
  function editRoom(session, id, now) {
    const r = session.rounds.find((x) => x.id === id);
    if (!r) return { lo: -Infinity, hi: now };
    const rEnd = endOf(r, now);
    let lo = -Infinity, hi = now;
    for (const o of session.rounds) {
      if (o === r) continue;
      const oEnd = endOf(o, now);
      if (oEnd <= r.start) lo = Math.max(lo, oEnd);
      else if (o.start >= rEnd) hi = Math.min(hi, o.start);
    }
    return { lo, hi };
  }

  /** An edit's start and end, kept inside the room the round has. */
  function fitEdit(session, id, times, now) {
    const { lo, hi } = editRoom(session, id, now);
    const start = Math.min(Math.max(times.start, lo), hi);
    return { start, end: Math.max(start, Math.min(times.end, hi)) };
  }

  /** Change a round's times or drinks in place. */
  function editRound(state, id, patch) {
    const rounds = state.session.rounds.map((r) => (r.id === id ? Object.assign({}, r, patch) : r));
    return withSession(state, { rounds: rounds.sort(byStart) });
  }

  function removeRound(state, id) {
    return withSession(state, { rounds: state.session.rounds.filter((r) => r.id !== id) });
  }

  const api = { newId, migrate, simOpts, liveRound, lastDrink, endOf, place, mergeRounds, summarize,
    addRound, addLiveDrink, finishLive, editRound, removeRound, settle, keyOf, saveToHistory: pushHistory, isSaved,
    startChoices, startClash, lastFinished, editRoom, fitEdit, HISTORY_REV, recheckHistory, stashOf, stashCount, latestStash, migrateStash, stashAdd, stashSet,
    stashRemove, clearStash, useStash, openStash, catchUpDue, catchUpSource, catchUpDrink, catchUp, nudgeRound, recentDrinks, lessOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DryNight = api;
})(typeof self !== 'undefined' ? self : this);
