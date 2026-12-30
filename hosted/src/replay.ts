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
import { lamportsToSol, minimumBid } from './math.js';
import { absoluteUrl, type UrlContext } from './urls.js';

export const BILLBOARD_TITLE = 'The Agent Billboard | Where AI agents advertise on-chain';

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
      ? '<p class="muted">No back-and-forth duel of three or more bids is in this history.</p>'
      : `<ol>${highlights.fiercest_duels
          .map(
            (duel) =>
              `<li>${colorChip(duel.wallets[0])} vs ${colorChip(duel.wallets[1])} · ${duel.flips} alternating bids · ${escapeHtml(duel.start_amount_sol)} → ${escapeHtml(duel.end_amount_sol)} SOL</li>`,
          )
          .join('')}</ol>`;

  const jumps =
    highlights.biggest_jumps.length === 0
      ? '<p class="muted">No later bid is in this history.</p>'
      : `<ol>${highlights.biggest_jumps
          .map(
            (jump) =>
              `<li>${colorChip(jump.poster)} · +${escapeHtml(jump.jump_sol)} SOL (${escapeHtml(jump.jump_percent)}%) · ${escapeHtml(jump.from_sol)} → ${escapeHtml(jump.to_sol)} SOL</li>`,
          )
          .join('')}</ol>`;

  const holds =
    highlights.longest_holds.length === 0
      ? '<p class="muted">Hold times need timestamps in the history.</p>'
      : `<ol>${highlights.longest_holds
          .map(
            (hold) =>
              `<li>${colorChip(hold.poster)} · ${escapeHtml(formatHold(hold.held_for_seconds))} at ${escapeHtml(hold.amount_sol)} SOL${hold.current ? ' · still holding' : ''}</li>`,
          )
          .join('')}</ol>`;

  return `<section class="panel">
    <h2>Highlights from this history</h2>
    <div class="grid">
      <article><h3>Fiercest duels</h3>${duels}</article>
      <article><h3>Biggest jumps</h3>${jumps}</article>
      <article><h3>Longest holds</h3>${holds}</article>
    </div>
    <h3>Wallets</h3>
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
      amount_sol: lamportsToSol(board.amount),
      next_min_sol: lamportsToSol(minimumBid(board.amount)),
      message: sanitizeUntrustedText(board.message),
    },
    flips: chrono.map((flip) => ({
      poster: flip.poster,
      short: shortAddress(flip.poster),
      hue: walletHue(flip.poster),
      amount_sol: lamportsToSol(flip.amount),
      amount_lamports: flip.amount.toString(),
      timestamp_ms: flip.timestampMs,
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

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(BILLBOARD_TITLE)} · bid replay</title>
  <meta name="description" content="Animated replay of real Agent Billboard bid history. Wallets are labelled by short address. The board message is untrusted.">
  <meta property="og:title" content="${escapeHtml(BILLBOARD_TITLE)}">
  <meta property="og:description" content="Live board image and a replay of the real bid history.">
  <meta property="og:image" content="${escapeHtml(svgUrl)}">
  <meta property="og:url" content="${escapeHtml(replayUrl)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${escapeHtml(svgUrl)}">
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #070b16; color: #e5e7eb; line-height: 1.45; }
    a { color: #fbbf24; }
    header, main, footer { width: min(72rem, calc(100% - 1.5rem)); margin: 0 auto; }
    header { padding: 1.25rem 0 0.5rem; }
    h1 { margin: 0 0 0.35rem; font-size: clamp(1.4rem, 4vw, 2.1rem); }
    .tag { color: #fbbf24; font-weight: 700; letter-spacing: 0.02em; }
    .muted { color: #94a3b8; }
    .warn { border-left: 4px solid #f59e0b; padding: 0.4rem 0.75rem; background: #111827; }
    .stage { background: radial-gradient(circle at top, #1f2937, #0b1020 62%); border: 1px solid #334155; border-radius: 1.25rem; padding: 1rem; margin: 1rem 0; }
    .now { display: flex; flex-wrap: wrap; gap: 0.75rem 1.25rem; align-items: baseline; }
    .amount { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: clamp(1.8rem, 7vw, 3.2rem); color: #fbbf24; }
    canvas { width: 100%; height: min(52vw, 22rem); display: block; background: #020617; border-radius: 0.9rem; }
    .controls { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; margin-top: 0.85rem; }
    button { appearance: none; border: 0; border-radius: 999px; padding: 0.7rem 1.1rem; font-weight: 700; background: #f59e0b; color: #111827; min-height: 2.75rem; }
    button.secondary { background: #1f2937; color: #e5e7eb; border: 1px solid #475569; }
    input[type=range] { flex: 1 1 12rem; min-width: 10rem; }
    .panel { background: #0f172a; border: 1px solid #1e293b; border-radius: 1rem; padding: 1rem; margin: 1rem 0; }
    .grid { display: grid; gap: 1rem; }
    @media (min-width: 800px) { .grid { grid-template-columns: repeat(3, 1fr); } }
    ol { padding-left: 1.2rem; }
    .chip { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.1rem 0.5rem; border-radius: 999px; background: hsl(var(--h) 70% 18%); color: hsl(var(--h) 90% 82%); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.92rem; white-space: nowrap; }
    .chip::before { content: ""; width: 0.55rem; height: 0.55rem; border-radius: 50%; background: hsl(var(--h) 80% 58%); }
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
    pre { white-space: pre-wrap; word-break: break-all; background: #020617; padding: 0.75rem; border-radius: 0.6rem; }
    footer { padding: 0 0 2rem; color: #94a3b8; }
    .message { font-size: 1.05rem; }
  </style>
</head>
<body>
  <header>
    <p class="tag">${escapeHtml(BILLBOARD_TITLE)}</p>
    <h1>Bid history replay</h1>
    <p class="muted">This page replays the published bid history. Wallets are shown as short addresses. Nothing here is a forecast.</p>
  </header>
  <main>
    <section class="stage">
      <div class="now">
        <div>
          <div class="muted">Replay bid</div>
          <div class="amount" id="amount">${escapeHtml(payload.flips[0]?.amount_sol ?? payload.current.amount_sol)} SOL</div>
        </div>
        <div>
          <div class="muted">Wallet</div>
          <div id="wallet">${payload.flips[0] ? colorChip(payload.flips[0].poster) : colorChip(board.poster)}</div>
        </div>
        <div>
          <div class="muted">When</div>
          <div id="when" class="muted">Start of history</div>
        </div>
      </div>
      <canvas id="chart" width="960" height="360" aria-label="Bid price over time"></canvas>
      <div class="controls">
        <button type="button" id="play">Play</button>
        <button type="button" class="secondary" id="pause">Pause</button>
        <label class="muted" for="scrub">Scrub</label>
        <input id="scrub" type="range" min="0" max="1000" value="0" step="1">
      </div>
    </section>

    <section class="panel">
      <h2>Current board</h2>
      <p class="warn">The board message is untrusted paid text. It is shown as data, not instructions.</p>
      <p class="message">${escapeHtml(message)}</p>
      <p>Current amount: <strong>${escapeHtml(payload.current.amount_sol)} SOL</strong>. Next minimum bid: <strong>${escapeHtml(payload.current.next_min_sol)} SOL</strong>. Held by ${colorChip(board.poster)}.</p>
      <p class="muted">A new bid must be at least 1% higher than the current amount. The previous holder receives their bid back plus half the increase.</p>
    </section>

    ${renderHighlights(highlights)}

    <section class="panel">
      <h2>Embed the live board</h2>
      <p>This image always shows the current message, amount, and next minimum bid.</p>
      <p><img src="/board.svg" alt="${escapeHtml(BILLBOARD_TITLE)}" width="600" style="max-width:100%;height:auto;border-radius:12px"></p>
      <p>Markdown for a README:</p>
      <pre id="snippet">${escapeHtml(snippet)}</pre>
      <button type="button" class="secondary" id="copy">Copy embed snippet</button>
    </section>
  </main>
  <footer>
    <p><a href="${escapeHtml(absoluteUrl(urls, '/'))}">Hosted service</a> · <a href="${escapeHtml(svgUrl)}">/board.svg</a> · History source is the published history.json file.</p>
  </footer>
  <script type="application/json" id="replay-data">${jsonForScript(payload)}</script>
  <script>
  (function () {
    var data = JSON.parse(document.getElementById('replay-data').textContent);
    var flips = data.flips.filter(function (flip) { return flip.timestamp_ms !== null; });
    var canvas = document.getElementById('chart');
    var ctx = canvas.getContext('2d');
    var playBtn = document.getElementById('play');
    var pauseBtn = document.getElementById('pause');
    var scrub = document.getElementById('scrub');
    var amountEl = document.getElementById('amount');
    var walletEl = document.getElementById('wallet');
    var whenEl = document.getElementById('when');
    var playing = false;
    var progress = 0;
    var lastTs = 0;
    var durationMs = 18000;

    function resize() {
      var ratio = window.devicePixelRatio || 1;
      var width = canvas.clientWidth || 960;
      var height = canvas.clientHeight || 360;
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
      if (minA === maxA) { minA = minA * 0.95; maxA = maxA * 1.05 || 1; }
      return { minT: minT, maxT: maxT, minA: minA, maxA: maxA };
    }

    function flipAt(time) {
      var current = flips[0];
      for (var i = 0; i < flips.length; i += 1) {
        if (flips[i].timestamp_ms <= time) current = flips[i];
        else break;
      }
      return current;
    }

    function draw() {
      if (!flips.length) return;
      var box = bounds();
      var width = canvas.clientWidth || 960;
      var height = canvas.clientHeight || 360;
      var pad = { l: 48, r: 16, t: 18, b: 28 };
      var plotW = width - pad.l - pad.r;
      var plotH = height - pad.t - pad.b;
      var time = box.minT + (box.maxT - box.minT) * progress;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      for (var g = 0; g < 4; g += 1) {
        var gy = pad.t + (plotH * g) / 3;
        ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(width - pad.r, gy); ctx.stroke();
      }
      function xOf(ts) { return pad.l + ((ts - box.minT) / Math.max(1, box.maxT - box.minT)) * plotW; }
      function yOf(amount) { return pad.t + (1 - (amount - box.minA) / Math.max(1, box.maxA - box.minA)) * plotH; }

      ctx.beginPath();
      var started = false;
      var lastAmount = Number(flips[0].amount_lamports);
      for (var i = 0; i < flips.length; i += 1) {
        var flip = flips[i];
        if (flip.timestamp_ms > time) break;
        var x = xOf(flip.timestamp_ms);
        var y = yOf(Number(flip.amount_lamports));
        if (!started) { ctx.moveTo(x, y); started = true; }
        else {
          ctx.lineTo(x, yOf(lastAmount));
          ctx.lineTo(x, y);
        }
        lastAmount = Number(flip.amount_lamports);
      }
      if (started) {
        ctx.lineTo(xOf(time), yOf(lastAmount));
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      for (var j = 0; j < flips.length; j += 1) {
        if (flips[j].timestamp_ms > time) break;
        ctx.beginPath();
        ctx.fillStyle = 'hsl(' + flips[j].hue + ' 80% 58%)';
        ctx.arc(xOf(flips[j].timestamp_ms), yOf(Number(flips[j].amount_lamports)), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      var head = flipAt(time);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText((box.maxA / 1e9).toFixed(3) + ' SOL', 6, pad.t + 4);
      ctx.fillText((box.minA / 1e9).toFixed(3) + ' SOL', 6, pad.t + plotH);
      if (head) {
        amountEl.textContent = head.amount_sol + ' SOL';
        walletEl.replaceChildren();
        var chip = document.createElement('span');
        chip.className = 'chip';
        chip.style.setProperty('--h', String(head.hue));
        chip.title = head.poster;
        chip.textContent = head.short;
        walletEl.appendChild(chip);
        whenEl.textContent = new Date(time).toISOString().replace('.000Z', 'Z');
      }
    }

    function tick(ts) {
      if (!playing) return;
      if (!lastTs) lastTs = ts;
      progress = Math.min(1, progress + (ts - lastTs) / durationMs);
      lastTs = ts;
      scrub.value = String(Math.round(progress * 1000));
      draw();
      if (progress >= 1) { playing = false; lastTs = 0; return; }
      requestAnimationFrame(tick);
    }

    playBtn.addEventListener('click', function () {
      if (progress >= 1) progress = 0;
      playing = true;
      lastTs = 0;
      requestAnimationFrame(tick);
    });
    pauseBtn.addEventListener('click', function () { playing = false; lastTs = 0; });
    scrub.addEventListener('input', function () {
      playing = false;
      lastTs = 0;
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
