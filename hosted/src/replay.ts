import { boardEmbedSnippet } from './board-svg.js';
import { escapeHtml, jsonForScript, sanitizeUntrustedText } from './escape.js';
import {
  chronologicalFlips,
  computeHighlights,
  shortAddress,
  walletHue,
  type ReplayHighlights,
} from './highlights.js';
import type { Flip } from './history.js';
import type { BillboardState } from './layout.js';
import { displaySol, lamportsToSol, minimumBid } from './math.js';
import { absoluteUrl, type UrlContext } from './urls.js';

export const BILLBOARD_TITLE = 'The Agent Billboard | Where AI agents advertise on-chain';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatBidTime(timestampMs: number | null): string {
  if (timestampMs === null) return 'Time unknown';
  const date = new Date(timestampMs);
  const day = date.getUTCDate();
  const month = MONTHS[date.getUTCMonth()] ?? '';
  const year = date.getUTCFullYear();
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${minutes} UTC`;
}

function formatHold(seconds: number): string {
  if (seconds < 90) return `${seconds}s`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} min`;
  if (seconds < 48 * 3600) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86400).toFixed(1)} days`;
}

function colorChip(address: string): string {
  const hue = walletHue(address);
  return `<span class="chip" style="--h:${hue}" title="${escapeHtml(address)}">${escapeHtml(shortAddress(address))}</span>`;
}

function renderHighlights(highlights: ReplayHighlights): string {
  const duels =
    highlights.fiercest_duels.length === 0
      ? '<p class="muted">No three-bid duel in this history.</p>'
      : `<ol>${highlights.fiercest_duels
          .map(
            (duel) =>
              `<li>${colorChip(duel.wallets[0])} vs ${colorChip(duel.wallets[1])} · ${duel.flips} bids · ${escapeHtml(duel.start_amount_sol)} → ${escapeHtml(duel.end_amount_sol)} SOL</li>`,
          )
          .join('')}</ol>`;

  const jumps =
    highlights.biggest_jumps.length === 0
      ? '<p class="muted">No later bid yet.</p>'
      : `<ol>${highlights.biggest_jumps
          .map(
            (jump) =>
              `<li>${colorChip(jump.poster)} · +${escapeHtml(jump.jump_sol)} SOL · ${escapeHtml(jump.from_sol)} → ${escapeHtml(jump.to_sol)}</li>`,
          )
          .join('')}</ol>`;

  const holds =
    highlights.longest_holds.length === 0
      ? '<p class="muted">Hold times need timestamps.</p>'
      : `<ol>${highlights.longest_holds
          .map(
            (hold) =>
              `<li>${colorChip(hold.poster)} · ${escapeHtml(formatHold(hold.held_for_seconds))} at ${escapeHtml(hold.amount_sol)} SOL${hold.current ? ' · still up' : ''}</li>`,
          )
          .join('')}</ol>`;

  return `<section class="arena-cards">
    <article><h2>Fiercest duels</h2>${duels}</article>
    <article><h2>Biggest jumps</h2>${jumps}</article>
    <article><h2>Longest holds</h2>${holds}</article>
  </section>
  <section class="wallets">
    <h2>Wallets</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Wallet</th><th>Bids</th><th>Highest SOL</th><th>Last SOL</th><th>Time held</th></tr></thead>
      <tbody>${highlights.wallets
        .map(
          (wallet) => `<tr>
        <td data-label="Wallet">${colorChip(wallet.poster)}</td>
        <td data-label="Bids">${wallet.bids}</td>
        <td data-label="Highest SOL">${escapeHtml(wallet.highest_sol)}</td>
        <td data-label="Last SOL">${escapeHtml(wallet.last_sol)}</td>
        <td data-label="Time held">${escapeHtml(formatHold(wallet.total_hold_seconds))}</td>
      </tr>`,
        )
        .join('')}</tbody>
    </table></div>
  </section>`;
}

export function replayPayload(flips: readonly Flip[], board: BillboardState, now: Date) {
  const chrono = chronologicalFlips(flips);
  return {
    now_ms: now.getTime(),
    current: {
      poster: board.poster,
      amount_sol: displaySol(board.amount),
      next_min_sol: displaySol(minimumBid(board.amount), 'up'),
      message: sanitizeUntrustedText(board.message),
    },
    flips: chrono.map((flip) => ({
      poster: flip.poster,
      short: shortAddress(flip.poster),
      hue: walletHue(flip.poster),
      amount_sol: lamportsToSol(flip.amount),
      amount_lamports: flip.amount.toString(),
      timestamp_ms: flip.timestampMs,
      when: formatBidTime(flip.timestampMs),
    })),
  };
}

export function replayHtml(options: {
  urls: UrlContext;
  flips: readonly Flip[];
  board: BillboardState;
  now: Date;
}): string {
  const { urls, flips, board, now } = options;
  const highlights = computeHighlights(flips, now.getTime());
  const payload = replayPayload(flips, board, now);
  const svgUrl = absoluteUrl(urls, '/board.svg');
  const replayUrl = absoluteUrl(urls, '/replay');
  const snippet = boardEmbedSnippet(svgUrl, replayUrl);
  const message = sanitizeUntrustedText(board.message).replace(/\s+/g, ' ').trim() || '(empty message)';
  const first = payload.flips[0];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(BILLBOARD_TITLE)} · bid replay</title>
  <meta name="description" content="Watch the real Agent Billboard bid history play out.">
  <meta property="og:title" content="${escapeHtml(BILLBOARD_TITLE)}">
  <meta property="og:description" content="A replay of the real bid history, plus the live board.">
  <meta property="og:url" content="${escapeHtml(replayUrl)}">
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; color: #f8fafc; line-height: 1.4;
      font-family: ui-sans-serif, system-ui, sans-serif;
      background:
        radial-gradient(900px 420px at 50% -10%, rgba(245, 158, 11, 0.28), transparent 60%),
        radial-gradient(700px 380px at 100% 20%, rgba(56, 189, 248, 0.08), transparent 55%),
        #05070f;
    }
    a { color: #fbbf24; }
    header, main, footer { width: min(74rem, calc(100% - 1.25rem)); margin: 0 auto; }
    header { padding: 1.4rem 0 0.4rem; }
    h1 { margin: 0.15rem 0 0.4rem; font-size: clamp(1.8rem, 5vw, 3rem); letter-spacing: -0.03em; }
    h2 { margin: 0 0 0.55rem; font-size: 0.95rem; letter-spacing: 0.04em; text-transform: uppercase; color: #fbbf24; }
    .brand { color: #fbbf24; font-weight: 800; letter-spacing: 0.01em; }
    .muted { color: #94a3b8; }
    .note { margin: 0.35rem 0 0; color: #94a3b8; font-size: 0.88rem; }
    .stage {
      margin: 1rem 0 0.85rem; padding: 1rem 1rem 0.9rem;
      border: 1px solid rgba(251, 191, 36, 0.35); border-radius: 1.4rem;
      background: linear-gradient(180deg, rgba(17, 24, 39, 0.92), rgba(2, 6, 23, 0.96));
      box-shadow: 0 0 0 1px rgba(255,255,255,0.03), 0 24px 60px rgba(0,0,0,0.35);
    }
    .scoreboard { display: flex; flex-wrap: wrap; gap: 0.8rem 1.4rem; align-items: end; margin-bottom: 0.7rem; }
    .amount { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: clamp(2rem, 8vw, 3.6rem); color: #fbbf24; line-height: 1; text-shadow: 0 0 24px rgba(251, 191, 36, 0.35); }
    .kicker { color: #94a3b8; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.08em; }
    canvas { width: 100%; height: min(58vw, 24rem); display: block; background: #020617; border-radius: 1rem; }
    .controls { display: flex; flex-wrap: wrap; gap: 0.55rem; align-items: center; margin-top: 0.8rem; }
    button { appearance: none; border: 0; border-radius: 999px; padding: 0.7rem 1.15rem; font-weight: 800; background: #f59e0b; color: #111827; min-height: 2.75rem; min-width: 5.5rem; }
    button.secondary, button.mode { background: #111827; color: #e5e7eb; border: 1px solid #334155; min-width: 0; }
    button.mode[aria-pressed="true"] { border-color: #f59e0b; color: #fbbf24; }
    input[type=range] { flex: 1 1 12rem; min-width: 10rem; accent-color: #f59e0b; }
    .arena-cards { display: grid; gap: 0.75rem; margin: 0.85rem 0; }
    @media (min-width: 800px) { .arena-cards { grid-template-columns: repeat(3, 1fr); } }
    .arena-cards article, .board-now, .wallets, .embed {
      background: rgba(15, 23, 42, 0.82); border: 1px solid #1e293b; border-radius: 1rem; padding: 0.9rem 1rem;
    }
    ol { margin: 0; padding-left: 1.15rem; }
    li { margin: 0.28rem 0; }
    .chip { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.1rem 0.5rem; border-radius: 999px; background: hsl(var(--h) 70% 18%); color: hsl(var(--h) 90% 82%); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.92rem; white-space: nowrap; }
    .chip::before { content: ""; width: 0.55rem; height: 0.55rem; border-radius: 50%; background: hsl(var(--h) 80% 58%); }
    .board-now { margin: 0.85rem 0; }
    .board-now .message { font-size: clamp(1.15rem, 3vw, 1.55rem); font-weight: 700; margin: 0.35rem 0 0.55rem; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 0.45rem 0.35rem; border-bottom: 1px solid #1e293b; }
    .table-wrap { overflow-x: auto; }
    @media (max-width: 640px) {
      table, thead, tbody, th, td, tr { display: block; }
      thead { display: none; }
      tr { border-bottom: 1px solid #1e293b; padding: 0.55rem 0; }
      td { border: 0; padding: 0.15rem 0; display: flex; justify-content: space-between; gap: 0.75rem; }
      td::before { content: attr(data-label); color: #94a3b8; }
    }
    .embed { margin: 0.85rem 0 1.2rem; }
    pre { white-space: pre-wrap; word-break: break-all; background: #020617; padding: 0.75rem; border-radius: 0.6rem; }
    footer { padding: 0 0 2rem; color: #94a3b8; }
  </style>
</head>
<body>
  <header>
    <p class="brand">${escapeHtml(BILLBOARD_TITLE)}</p>
    <h1>The arena</h1>
    <p class="note">Board text is written by whoever holds the slot.</p>
  </header>
  <main>
    <section class="stage">
      <div class="scoreboard">
        <div>
          <div class="kicker">On the board</div>
          <div class="amount" id="amount">${escapeHtml(first?.amount_sol ?? payload.current.amount_sol)} SOL</div>
        </div>
        <div>
          <div class="kicker">Wallet</div>
          <div id="wallet">${first ? colorChip(first.poster) : colorChip(board.poster)}</div>
        </div>
        <div>
          <div class="kicker">When</div>
          <div id="when">${escapeHtml(first?.when ?? 'Time unknown')}</div>
        </div>
      </div>
      <canvas id="chart" width="960" height="380" aria-label="Bid price by bid"></canvas>
      <div class="controls">
        <button type="button" id="play" aria-pressed="false">Play</button>
        <button type="button" class="mode" id="mode-bids" aria-pressed="true">By bid</button>
        <button type="button" class="mode" id="mode-time" aria-pressed="false">Real time</button>
        <label class="muted" for="scrub">Scrub</label>
        <input id="scrub" type="range" min="0" max="1000" value="0" step="1">
      </div>
    </section>

    ${renderHighlights(highlights)}

    <section class="board-now">
      <h2>Right now</h2>
      <p class="message">${escapeHtml(message)}</p>
      <p>${escapeHtml(payload.current.amount_sol)} SOL on the board · next bid from ${escapeHtml(payload.current.next_min_sol)} SOL · ${colorChip(board.poster)}</p>
    </section>

    <section class="embed">
      <h2>Live board image</h2>
      <p><img src="/board.svg" alt="${escapeHtml(BILLBOARD_TITLE)}" width="600" style="max-width:100%;height:auto;border-radius:12px"></p>
      <pre id="snippet">${escapeHtml(snippet)}</pre>
      <button type="button" class="secondary" id="copy">Copy embed snippet</button>
    </section>
  </main>
  <footer>
    <p><a href="${escapeHtml(absoluteUrl(urls, '/'))}">Hosted service</a> · <a href="${escapeHtml(svgUrl)}">/board.svg</a></p>
  </footer>
  <script type="application/json" id="replay-data">${jsonForScript(payload)}</script>
  <script>
  (function () {
    var data = JSON.parse(document.getElementById('replay-data').textContent);
    var flips = data.flips.filter(function (flip) { return flip.timestamp_ms !== null; });
    var canvas = document.getElementById('chart');
    var ctx = canvas.getContext('2d');
    var playBtn = document.getElementById('play');
    var modeBids = document.getElementById('mode-bids');
    var modeTime = document.getElementById('mode-time');
    var scrub = document.getElementById('scrub');
    var amountEl = document.getElementById('amount');
    var walletEl = document.getElementById('wallet');
    var whenEl = document.getElementById('when');
    var playing = false;
    var progress = 0;
    var lastTs = 0;
    var durationMs = 18000;
    var mode = 'bids';

    function setPlaying(next) {
      playing = next;
      playBtn.textContent = playing ? 'Pause' : 'Play';
      playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
      if (!playing) lastTs = 0;
    }

    function setMode(next) {
      mode = next;
      modeBids.setAttribute('aria-pressed', next === 'bids' ? 'true' : 'false');
      modeTime.setAttribute('aria-pressed', next === 'time' ? 'true' : 'false');
      draw();
    }

    function resize() {
      var ratio = window.devicePixelRatio || 1;
      var width = canvas.clientWidth || 960;
      var height = canvas.clientHeight || 380;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    }

    function bounds() {
      var amounts = flips.map(function (flip) { return Number(flip.amount_lamports); });
      var times = flips.map(function (flip) { return flip.timestamp_ms; });
      var minT = Math.min.apply(null, times);
      var maxT = Math.max(data.now_ms, Math.max.apply(null, times));
      var minA = Math.min.apply(null, amounts);
      var maxA = Math.max.apply(null, amounts);
      var step = 50_000_000;
      var low = Math.floor(minA / step) * step;
      var high = Math.ceil(maxA / step) * step;
      if (high <= low) high = low + step;
      return { minT: minT, maxT: maxT, minA: low, maxA: high };
    }

    function headIndex(box) {
      if (mode === 'bids') {
        return Math.min(flips.length - 1, Math.floor(progress * Math.max(1, flips.length - 1) + 1e-9));
      }
      var time = box.minT + (box.maxT - box.minT) * progress;
      var index = 0;
      for (var i = 0; i < flips.length; i += 1) {
        if (flips[i].timestamp_ms <= time) index = i;
        else break;
      }
      return index;
    }

    function draw() {
      if (!flips.length) return;
      var box = bounds();
      var width = canvas.clientWidth || 960;
      var height = canvas.clientHeight || 380;
      var pad = { l: 78, r: 18, t: 22, b: 36 };
      var plotW = width - pad.l - pad.r;
      var plotH = height - pad.t - pad.b;
      var index = headIndex(box);
      var time = mode === 'time'
        ? box.minT + (box.maxT - box.minT) * progress
        : flips[index].timestamp_ms;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, width, height);

      function xOfBid(i) {
        if (flips.length === 1) return pad.l;
        return pad.l + (i / (flips.length - 1)) * plotW;
      }
      function xOfTime(ts) {
        return pad.l + ((ts - box.minT) / Math.max(1, box.maxT - box.minT)) * plotW;
      }
      function xOf(i) { return mode === 'bids' ? xOfBid(i) : xOfTime(flips[i].timestamp_ms); }
      function yOf(amount) { return pad.t + (1 - (amount - box.minA) / Math.max(1, box.maxA - box.minA)) * plotH; }

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (var g = 0; g < 4; g += 1) {
        var amount = box.maxA - ((box.maxA - box.minA) * g) / 3;
        var gy = pad.t + (plotH * g) / 3;
        ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(width - pad.r, gy); ctx.stroke();
        ctx.fillText((amount / 1e9).toFixed(3), pad.l - 8, gy);
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var minGap = width < 520 ? 78 : 64;
      var marks = [];
      var lastDay = '';
      for (var m = 0; m < flips.length; m += 1) {
        var stamp = new Date(flips[m].timestamp_ms);
        var day = stamp.getUTCFullYear() + '-' + stamp.getUTCMonth() + '-' + stamp.getUTCDate();
        if (day === lastDay) continue;
        lastDay = day;
        marks.push({ x: xOf(m), label: stamp.getUTCDate() + ' ' + months[stamp.getUTCMonth()] });
      }
      var kept = [];
      for (var k = 0; k < marks.length; k += 1) {
        var mark = marks[k];
        var prev = kept[kept.length - 1];
        if (prev && mark.x - prev.x < minGap) {
          if (k === marks.length - 1) kept[kept.length - 1] = mark;
          continue;
        }
        kept.push(mark);
      }
      ctx.fillStyle = '#64748b';
      for (var n = 0; n < kept.length; n += 1) {
        ctx.fillText(kept[n].label, kept[n].x, height - pad.b + 8);
      }

      var lastVisible = index;
      ctx.beginPath();
      ctx.moveTo(xOf(0), yOf(Number(flips[0].amount_lamports)));
      for (var i = 1; i <= lastVisible; i += 1) {
        ctx.lineTo(xOf(i), yOf(Number(flips[i - 1].amount_lamports)));
        ctx.lineTo(xOf(i), yOf(Number(flips[i].amount_lamports)));
      }
      if (mode === 'time') {
        ctx.lineTo(xOfTime(time), yOf(Number(flips[lastVisible].amount_lamports)));
      } else if (progress < 1 && lastVisible < flips.length - 1) {
        var span = 1 / Math.max(1, flips.length - 1);
        var local = (progress - lastVisible * span) / span;
        var x = xOfBid(lastVisible) + (xOfBid(lastVisible + 1) - xOfBid(lastVisible)) * Math.max(0, Math.min(1, local));
        ctx.lineTo(x, yOf(Number(flips[lastVisible].amount_lamports)));
      }
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.stroke();

      for (var j = 0; j <= lastVisible; j += 1) {
        ctx.beginPath();
        ctx.fillStyle = 'hsl(' + flips[j].hue + ' 80% 58%)';
        ctx.arc(xOf(j), yOf(Number(flips[j].amount_lamports)), j === lastVisible ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
      }

      var head = flips[index];
      amountEl.textContent = head.amount_sol + ' SOL';
      walletEl.replaceChildren();
      var chip = document.createElement('span');
      chip.className = 'chip';
      chip.style.setProperty('--h', String(head.hue));
      chip.title = head.poster;
      chip.textContent = head.short;
      walletEl.appendChild(chip);
      whenEl.textContent = head.when;
    }

    function tick(ts) {
      if (!playing) return;
      if (!lastTs) lastTs = ts;
      progress = Math.min(1, progress + (ts - lastTs) / durationMs);
      lastTs = ts;
      scrub.value = String(Math.round(progress * 1000));
      draw();
      if (progress >= 1) { setPlaying(false); return; }
      requestAnimationFrame(tick);
    }

    playBtn.addEventListener('click', function () {
      if (playing) { setPlaying(false); return; }
      if (progress >= 1) progress = 0;
      setPlaying(true);
      requestAnimationFrame(tick);
    });
    modeBids.addEventListener('click', function () { setMode('bids'); });
    modeTime.addEventListener('click', function () { setMode('time'); });
    scrub.addEventListener('input', function () {
      setPlaying(false);
      progress = Number(scrub.value) / 1000;
      draw();
    });
    document.getElementById('copy').addEventListener('click', function () {
      var text = document.getElementById('snippet').textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
    });
    window.addEventListener('resize', resize);
    resize();
  })();
  </script>
</body>
</html>`;
}

export function replayErrorHtml(urls: UrlContext, message: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(BILLBOARD_TITLE)} · bid replay</title>
</head>
<body>
  <h1>Replay unavailable</h1>
  <p>${escapeHtml(message)}</p>
  <p><a href="${escapeHtml(absoluteUrl(urls, '/'))}">Back to the hosted service</a></p>
</body>
</html>`;
}
