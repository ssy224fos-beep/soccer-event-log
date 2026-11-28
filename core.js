/* 試合時刻の純粋関数。画面や保存先に依存しません。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MatchCore = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const PERIODS = {
    first:       { label:'前半', start:0,    end:2700, at:45,  order:0 },
    second:      { label:'後半', start:2700, end:5400, at:90,  order:1 },
    'extra-first':{ label:'延長前半', start:5400, end:6300, at:105, order:2 },
    'extra-second':{label:'延長後半', start:6300, end:7200, at:120, order:3 }
  };
  const pad = n => String(n).padStart(2, '0');
  const clampSeconds = (period, seconds) => Math.max(PERIODS[period]?.start ?? 0, Math.round(Number(seconds) || 0));
  function formatTime(period, seconds) {
    const p = PERIODS[period] || PERIODS.first;
    const s = clampSeconds(period, seconds);
    if (s > p.end) {
      const over = s - p.end;
      return `${p.at}+${Math.floor(over / 60)}:${pad(over % 60)}`;
    }
    return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  }
  function parseTime(period, input) {
    const p = PERIODS[period];
    if (!p || typeof input !== 'string') return null;
    const t = input.trim().replace(/：/g, ':').replace(/＋/g, '+');
    const at = t.match(/^(\d{1,3})\+(\d{1,3}):(\d{1,2})$/);
    if (at) {
      const [, base, plus, seconds] = at.map(Number);
      if (base !== p.at || seconds > 59 || plus > 120) return null;
      return p.end + plus * 60 + seconds;
    }
    const regular = t.match(/^(\d{1,3}):(\d{1,2})$/);
    if (!regular) return null;
    const min = Number(regular[1]);
    const sec = Number(regular[2]);
    if (sec > 59 || min * 60 + sec < p.start || min * 60 + sec > p.end) return null;
    return min * 60 + sec;
  }
  function clockSeconds(match, now = Date.now()) {
    if (!match?.clock) return 0;
    const base = Number(match.clock.seconds) || 0;
    if (!match.clock.running) return Math.floor(base);
    return Math.floor(base + Math.max(0, now - match.clock.anchorWallMs) / 1000);
  }
  function chronological(events) {
    return [...events].sort((a, b) =>
      (PERIODS[a.period]?.order ?? 99) - (PERIODS[b.period]?.order ?? 99) ||
      a.seconds - b.seconds || (a.order || 0) - (b.order || 0));
  }
  return { PERIODS, formatTime, parseTime, clampSeconds, clockSeconds, chronological };
});