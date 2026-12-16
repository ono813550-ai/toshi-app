// 図・表・グラフを描く部品（SVG と HTML の表）。
// 実在の会社のチャートや決算書は権利の問題があるので載せない。
// チャートは「本物と同じ形」をこのファイルの中で作った架空の値動きで描き、決算書は実物の書式をまねた架空の会社の見本にする。
// 使い方：figs-data.js の window.FIGS[単元ID] = [図の設定, ...] を、単元の画面で renderFig() が描く。
(function () {
  const UP = "#d64545", DOWN = "#2f6fb5", GRID = "#e3e8ec", SUB = "#6b7780", MAIN = "#1f5c8b";
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmt = n => Math.round(n).toLocaleString("ja-JP");

  // 決まった値動きを毎回同じに作るための乱数（seed が同じなら同じ並び）
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // 値動きの型。終値の目標の道すじ（path）と、出来高の山（spikes）を決める
  function makeSeries(pattern, n, seed) {
    const r = rng(seed || 7), path = [], vol = [], info = {};
    let p = 1000;
    for (let i = 0; i < n; i++) {
      const noise = (r() - 0.5);
      if (pattern === "up") { p *= 1 + 0.006 + noise * 0.028 - (i % 11 > 7 ? 0.012 : 0); }
      else if (pattern === "down") { p *= 1 - 0.006 + noise * 0.028 + (i % 11 > 7 ? 0.01 : 0); }
      else if (pattern === "range-breakout") {
        const cut = Math.floor(n * 0.7);
        if (i < cut) p = 1000 + Math.sin(i / 2.2) * 42 + noise * 18;
        else p = p * (1 + 0.018 + noise * 0.02);
        info.resistance = 1050; info.support = 955; info.breakout = cut;
      }
      else if (pattern === "golden") { const m = Math.floor(n * 0.45); p *= i < m ? 1 - 0.007 + noise * 0.02 : 1 + 0.011 + noise * 0.02; info.turn = m; }
      else if (pattern === "pullback") { p *= 1 + (i % 12 < 8 ? 0.012 : -0.011) + noise * 0.012; }
      else if (pattern === "gap") { const g = Math.floor(n * 0.75); p *= i === g ? 0.86 : 1 + (i < g ? 0.005 : -0.002) + noise * 0.02; info.gap = g; }
      else if (pattern === "stop") { const b = Math.floor(n * 0.5); p *= 1 + (i < b ? 0.008 : -0.009) + noise * 0.016; info.buy = b; }
      path.push(p);
      vol.push(100 + r() * 60);
    }
    if (info.buy != null) { info.buyPrice = path[info.buy]; info.stopPrice = path[info.buy] * 0.93; info.stopHit = path.findIndex((v, i) => i > info.buy && v < info.stopPrice); if (info.stopHit < 0) delete info.stopHit; }
    if (info.breakout != null) for (let i = info.breakout; i < n; i++) vol[i] *= 2.4;
    if (info.gap != null) vol[info.gap] *= 4;
    // 終値の道すじから、始値・高値・安値・終値（ローソク足の4つの値）を作る
    const ohlc = path.map((c, i) => {
      const o = i === 0 ? c * (1 - 0.01) : (info.gap === i ? c * 1.01 : path[i - 1] * (1 + (r() - 0.5) * 0.008));
      const hi = Math.max(o, c) * (1 + r() * 0.012), lo = Math.min(o, c) * (1 - r() * 0.012);
      return { o, h: hi, l: lo, c };
    });
    return { ohlc, vol, info };
  }
  const sma = (a, k) => a.map((_, i) => i < k - 1 ? null : a.slice(i - k + 1, i + 1).reduce((s, x) => s + x, 0) / k);
  function rsi(c, k = 14) {
    const out = c.map(() => null); let g = 0, l = 0;
    for (let i = 1; i < c.length; i++) {
      const d = c[i] - c[i - 1];
      if (i <= k) { g += Math.max(d, 0); l += Math.max(-d, 0); if (i === k) out[i] = 100 - 100 / (1 + (g / k) / ((l / k) || 1e-9)); }
      else { g = (g * (k - 1) + Math.max(d, 0)) / k; l = (l * (k - 1) + Math.max(-d, 0)) / k; out[i] = 100 - 100 / (1 + g / (l || 1e-9)); }
    }
    return out;
  }

  // ローソク足チャート（必要なら移動平均線・水平線・出来高・RSI・目印）
  function candles(f) {
    const n = f.n || 40, s = makeSeries(f.pattern, n, f.seed);
    const W = 360, padL = 8, padR = 44, top = 10, H1 = 170, volH = f.volume ? 46 : 0, rsiH = f.rsi ? 60 : 0, gap = 8;
    const H = top + H1 + (volH ? gap + volH : 0) + (rsiH ? gap + rsiH : 0) + 18;
    const closes = s.ohlc.map(x => x.c);
    const mas = (f.ma || []).map(k => ({ k, v: sma(closes, k) }));
    if (mas.length >= 2) { const [A, B] = mas; for (let i = 1; i < n; i++) if (A.v[i - 1] != null && B.v[i - 1] != null && A.v[i - 1] <= B.v[i - 1] && A.v[i] > B.v[i]) { s.info.gc = i; break; } }
    const lines = (f.lines || []).map(L => ({ ...L, y: typeof L.y === "number" ? L.y : s.info[L.y] })).filter(L => L.y != null);
    const all = s.ohlc.flatMap(x => [x.h, x.l]).concat(lines.map(L => L.y));
    let lo = Math.min(...all), hi = Math.max(...all); const m = (hi - lo) * 0.06; lo -= m; hi += m;
    const cw = (W - padL - padR) / n, X = i => padL + cw * i + cw / 2, Y = v => top + (hi - v) / (hi - lo) * H1;
    let g = "";
    for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, y = Y(v); g += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${W - padR + 4}" y="${y + 4}" font-size="10" fill="${SUB}">${fmt(v)}</text>`; }
    s.ohlc.forEach((x, i) => {
      const col = x.c >= x.o ? UP : DOWN, bw = Math.max(cw * 0.62, 1.5), y1 = Y(Math.max(x.o, x.c)), y2 = Y(Math.min(x.o, x.c));
      g += `<line x1="${X(i)}" x2="${X(i)}" y1="${Y(x.h)}" y2="${Y(x.l)}" stroke="${col}" stroke-width="1"/>`;
      g += `<rect x="${X(i) - bw / 2}" y="${y1}" width="${bw}" height="${Math.max(y2 - y1, 1)}" fill="${x.c >= x.o ? "#fff" : col}" stroke="${col}"/>`;
    });
    const maCol = ["#e08a00", "#2a9d5c", "#8a4fbf"];
    mas.forEach((M, j) => { const pts = M.v.map((v, i) => v == null ? null : `${X(i)},${Y(v)}`).filter(Boolean).join(" "); g += `<polyline points="${pts}" fill="none" stroke="${maCol[j]}" stroke-width="1.6"/>`; });
    lines.forEach(L => { const y = Y(L.y); g += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="${L.color || "#555"}" stroke-dasharray="5 3" stroke-width="1.3"/><text x="${padL + 2}" y="${y - 3}" font-size="10.5" font-weight="bold" paint-order="stroke" stroke="#fff" stroke-width="3" fill="${L.color || "#555"}">${esc(L.label)}</text>`; });
    (f.marks || []).forEach(M => {
      const i = typeof M.i === "number" ? M.i : s.info[M.i]; if (i == null) return;
      const x = s.ohlc[i], up = M.pos !== "below", y = up ? Y(x.h) - 6 : Y(x.l) + 6;
      g += `<path d="M${X(i)},${y} l-5,${up ? -9 : 9} h10 z" fill="${M.color || MAIN}"/><text x="${Math.min(Math.max(X(i), 30), W - padR - 30)}" y="${up ? y - 13 : y + 21}" font-size="11" text-anchor="middle" fill="${M.color || MAIN}" font-weight="bold" paint-order="stroke" stroke="#fff" stroke-width="3">${esc(M.label)}</text>`;
    });
    let yb = top + H1;
    if (volH) {
      yb += gap; const vmax = Math.max(...s.vol);
      g += `<text x="${padL}" y="${yb + 9}" font-size="10" fill="${SUB}">出来高</text>`;
      s.vol.forEach((v, i) => { const h = v / vmax * (volH - 12); g += `<rect x="${X(i) - cw * 0.31}" y="${yb + volH - h}" width="${cw * 0.62}" height="${h}" fill="#9fb3c4"/>`; });
      yb += volH;
    }
    if (rsiH) {
      yb += gap; const R = rsi(closes), Yr = v => yb + (100 - v) / 100 * rsiH;
      g += `<rect x="${padL}" y="${yb}" width="${W - padL - padR}" height="${rsiH}" fill="none" stroke="${GRID}"/>`;
      [70, 30].forEach(v => { g += `<line x1="${padL}" x2="${W - padR}" y1="${Yr(v)}" y2="${Yr(v)}" stroke="#bbb" stroke-dasharray="3 3"/><text x="${W - padR + 4}" y="${Yr(v) + 4}" font-size="10" fill="${SUB}">${v}</text>`; });
      g += `<polyline points="${R.map((v, i) => v == null ? null : `${X(i)},${Yr(v)}`).filter(Boolean).join(" ")}" fill="none" stroke="#8a4fbf" stroke-width="1.5"/><text x="${padL + 2}" y="${yb + 11}" font-size="10" fill="${SUB}">RSI（14日）</text>`;
      yb += rsiH;
    }
    g += `<text x="${padL}" y="${H - 4}" font-size="10" fill="${SUB}">← 古い　　　日足（1本＝1日）　　　新しい →</text>`;
    const legend = [`<span><i style="border:1.5px solid ${UP};background:#fff"></i>陽線（上がった日）</span>`, `<span><i style="background:${DOWN}"></i>陰線（下がった日）</span>`]
      .concat(mas.map((M, j) => `<span><i style="background:${maCol[j]};height:3px"></i>${M.k}日移動平均線</span>`)).join("");
    return wrap(f, `<svg viewBox="0 0 ${W} ${H}" class="fig-svg" role="img" aria-label="${esc(f.title || "チャートの見本")}">${g}</svg><div class="fig-legend">${legend}</div>`, "架空の値動きで描いた見本です（実在の銘柄ではありません）。");
  }

  // ローソク足1本の読み方
  function anatomy(f) {
    const one = (x, col, fill, name) => `<g transform="translate(${x},0)"><line x1="40" x2="40" y1="20" y2="190" stroke="${col}" stroke-width="2"/><rect x="22" y="60" width="36" height="90" fill="${fill}" stroke="${col}" stroke-width="2"/>
      <text x="40" y="212" text-anchor="middle" font-size="13" font-weight="bold" fill="${col}">${name}</text></g>`;
    const lab = (x, y, t, anchor = "start") => `<text x="${x}" y="${y}" font-size="11.5" fill="#333" text-anchor="${anchor}">${t}</text>`;
    const tick = (x1, x2, y) => `<line x1="${x1}" x2="${x2}" y1="${y}" y2="${y}" stroke="#999" stroke-dasharray="2 2"/>`;
    const svg = `<svg viewBox="0 0 360 222" class="fig-svg">${one(30, UP, "#fff", "陽線")}${one(250, DOWN, DOWN, "陰線")}
      ${tick(72, 110, 20)}${lab(112, 24, "高値（一番高い）")}${tick(72, 110, 60)}${lab(112, 64, "終値（終わり）")}${tick(72, 110, 150)}${lab(112, 154, "始値（始まり）")}${tick(72, 110, 190)}${lab(112, 194, "安値（一番安い）")}
      ${lab(48, 108, "実体", "end")}${lab(48, 40, "上ヒゲ", "end")}${tick(245, 272, 60)}${lab(242, 64, "始値", "end")}${tick(245, 272, 150)}${lab(242, 154, "終値", "end")}</svg>`;
    return wrap(f, svg, "陽線は終値が始値より高い日（白や赤で描くことが多い）、陰線は終値が始値より安い日（黒や青で描くことが多い）。色は証券会社のアプリによってちがいます。");
  }

  // 表（決算書の見本にも使う）
  function table(f) {
    const head = f.head ? `<tr>${f.head.map(h => `<th>${esc(h)}</th>`).join("")}</tr>` : "";
    const rows = f.rows.map(r => {
      const cells = Array.isArray(r) ? r : r.c, cls = Array.isArray(r) ? "" : (r.cls || "");
      return `<tr class="${cls}">${cells.map((c, j) => `<td${j && f.num !== false ? ' class="n"' : ""}${!Array.isArray(r) && r.indent && j === 0 ? ` style="padding-left:${r.indent * 14 + 6}px"` : ""}>${c}</td>`).join("")}</tr>`;
    }).join("");
    return wrap(f, `${f.doc ? `<div class="doc-head"><b>${esc(f.doc)}</b><span>${esc(f.docSub || "")}</span></div>` : ""}<div class="fig-tablewrap"><table class="fig-table${f.doc ? " doc" : ""}${f.center ? " center" : ""}">${head}${rows}</table></div>`, f.sample ? "架空の会社の見本です（数字はすべて架空）。実物の書式をまねています。" : "");
  }

  // 貸借対照表を、大きさのわかる箱で描く
  function bs(f) {
    const L = f.assets, R1 = f.liabilities, R2 = f.equity, tot = L.reduce((s, x) => s + x[1], 0), H = 220;
    const box = (x, w, items, col, y0) => { let y = y0, g = ""; items.forEach(([t, v]) => { const h = v / tot * H; g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}" stroke="#fff" stroke-width="2"/><text x="${x + w / 2}" y="${y + h / 2 + 4}" font-size="11" text-anchor="middle" fill="#fff">${esc(t)} ${fmt(v)}</text>`; y += h; }); return [g, y]; };
    const [a] = box(20, 150, L, "#4b7fa8", 26), [b, y2] = box(190, 150, R1, "#c27c3a", 26), [c] = box(190, 150, R2, "#3d9a6b", y2);
    const svg = `<svg viewBox="0 0 360 ${H + 40}" class="fig-svg"><text x="95" y="18" font-size="12" text-anchor="middle" font-weight="bold">資産（持っているもの）</text><text x="265" y="18" font-size="12" text-anchor="middle" font-weight="bold">負債＋純資産（お金の出どころ）</text>${a}${b}${c}</svg>`;
    return wrap(f, svg, "左右の合計はいつも同じ（資産＝負債＋純資産）。架空の会社の見本です（単位：億円）。");
  }

  // 棒グラフ・折れ線グラフ・円グラフ
  function bars(f) {
    const n = f.values.length, W = 360, H = 190, pad = 26, max = Math.max(...f.values) * 1.12, bw = (W - pad * 2) / n;
    let g = `<line x1="${pad}" x2="${W - pad}" y1="${H - 30}" y2="${H - 30}" stroke="#bbb"/>`;
    f.values.forEach((v, i) => { const h = v / max * (H - 50), x = pad + bw * i + bw * 0.18; g += `<rect x="${x}" y="${H - 30 - h}" width="${bw * 0.64}" height="${h}" fill="${(f.colors || [])[i] || f.color || MAIN}" rx="2"/><text x="${x + bw * 0.32}" y="${H - 34 - h}" font-size="11" text-anchor="middle" font-weight="bold">${esc(f.fmt ? f.fmt(v) : fmt(v) + (f.unit || ""))}</text><text x="${x + bw * 0.32}" y="${H - 14}" font-size="10.5" text-anchor="middle" fill="${SUB}">${esc(f.labels[i])}</text>`; });
    return wrap(f, `<svg viewBox="0 0 ${W} ${H}" class="fig-svg">${g}</svg>`, f.note0 || "");
  }
  function lines(f) {
    const W = 360, H = 200, pl = 56, pr = 14, pt = 12, pb = 28, n = f.x.length;
    const all = f.series.flatMap(s => s.values), lo0 = f.zero === false ? Math.min(...all) : Math.min(0, ...all);
    // 目盛りがきりのいい数字になるように、上限を切り上げる
    const raw = (Math.max(...all) - lo0) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(v => v >= raw), min = Math.floor(lo0 / step) * step, max = min + step * Math.ceil((Math.max(...all) - min) / step);
    const X = i => pl + (W - pl - pr) * i / (n - 1), Y = v => pt + (max - v) / (max - min) * (H - pt - pb);
    let g = "";
    for (let v = min; v <= max + step / 2; v += step) { g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="${GRID}"/><text x="${pl - 4}" y="${Y(v) + 4}" font-size="10" text-anchor="end" fill="${SUB}">${esc(f.yfmt ? f.yfmt(v) : fmt(v))}</text>`; }
    f.x.forEach((t, i) => { if (i % (f.xstep || 1) === 0 || i === n - 1) g += `<text x="${X(i)}" y="${H - 10}" font-size="10" text-anchor="middle" fill="${SUB}">${esc(t)}</text>`; });
    const cols = ["#d64545", MAIN, "#2a9d5c", "#e08a00"];
    f.series.forEach((s, j) => { g += `<polyline points="${s.values.map((v, i) => `${X(i)},${Y(v)}`).join(" ")}" fill="none" stroke="${s.color || cols[j]}" stroke-width="2.2"/>${f.legend ? "" : `<text x="${X(n - 1) - 2}" y="${Y(s.values[n - 1]) - 6}" font-size="11" text-anchor="end" font-weight="bold" fill="${s.color || cols[j]}" paint-order="stroke" stroke="#fff" stroke-width="3">${esc(s.name)}</text>`}`; });
    const leg = f.legend ? `<div class="fig-legend">${f.series.map((s, j) => `<span><i style="background:${s.color || cols[j]};height:3px"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
    return wrap(f, `<svg viewBox="0 0 ${W} ${H}" class="fig-svg">${g}</svg>${leg}`, f.note0 || "");
  }
  function pie(f) {
    const tot = f.items.reduce((s, x) => s + x[1], 0), cx = 95, cy = 95, R = 80, r0 = 46;
    const cols = ["#1f5c8b", "#d64545", "#e08a00", "#2a9d5c", "#8a4fbf", "#9fb3c4"];
    let a = -Math.PI / 2, g = "", leg = "";
    f.items.forEach(([t, v], i) => {
      const b = a + v / tot * Math.PI * 2, big = b - a > Math.PI ? 1 : 0, p = (ang, rr) => `${cx + rr * Math.cos(ang)},${cy + rr * Math.sin(ang)}`;
      g += `<path d="M${p(a, R)} A${R},${R} 0 ${big} 1 ${p(b, R)} L${p(b, r0)} A${r0},${r0} 0 ${big} 0 ${p(a, r0)} Z" fill="${cols[i % 6]}"/>`;
      leg += `<text x="200" y="${30 + i * 22}" font-size="12"><tspan fill="${cols[i % 6]}">■</tspan> ${esc(t)}　${v}${f.unit || "%"}</text>`; a = b;
    });
    return wrap(f, `<svg viewBox="0 0 360 190" class="fig-svg">${g}<text x="${cx}" y="${cy + 5}" font-size="13" text-anchor="middle" font-weight="bold">${esc(f.center || "")}</text>${leg}</svg>`, f.note0 || "");
  }

  function wrap(f, inner, autoNote) {
    const note = [f.note, autoNote].filter(Boolean).join("　");
    return `<figure class="fig">${f.title ? `<figcaption>${esc(f.title)}</figcaption>` : ""}${inner}${note ? `<div class="fig-note">${esc(note)}</div>` : ""}</figure>`;
  }

  const R = { candles, anatomy, table, bs, bars, lines, pie };
  window.renderFig = f => (R[f.type] ? R[f.type](f) : "");
})();
