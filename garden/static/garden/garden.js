/* Sproutly garden renderer v2: calm botanical style, no emoji.
   Put in: garden/static/garden/garden.js
   It only DRAWS. Django supplies freshness, late tasks and health.
   Call: renderGarden(element, data, {popId, onPlant}) */
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const HUE = [350, 38, 265, 15, 205];                 // muted flower colour per bed
  // per weather tier: sky top, sky bottom, back hill, mid hill, ground
  const PAL = [["#cfe6ee","#f8f0dc","#cfe0c4","#b4d2ab","#98c093"],
               ["#d3dde1","#eeece4","#c9d8c3","#adc7a7","#92b08f"],
               ["#b5c0c6","#dde1df","#b9c7b8","#9fb59d","#869f86"]];
  const LEAF = "M0,0 C6,-7 17,-7 25,0 C17,6 6,6 0,0Z";

  const weed = (x, y) => `<g stroke="hsl(70,22%,34%)" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M${x},${y} q-2,-9 -7,-15"/><path d="M${x},${y} q0,-10 1,-18"/><path d="M${x},${y} q3,-8 8,-13"/></g>`;
  const cloud = (x, y, o) => `<g class="cl" style="animation-delay:-${x / 20}s"><g transform="translate(${x},${y})" fill="#fff" opacity="${o}" filter="url(#bl)"><ellipse rx="38" ry="11"/><ellipse cx="-20" cy="3" rx="22" ry="9"/><ellipse cx="22" cy="4" rx="26" ry="9"/></g></g>`;
  const bfly = (x, y, d) => `<g class="fly" style="animation-delay:-${d}s"><g transform="translate(${x},${y})"><ellipse cx="-4" rx="4.5" ry="2.6" transform="rotate(-25 -4 0)" fill="hsl(350,50%,74%)"/><ellipse cx="4" rx="4.5" ry="2.6" transform="rotate(25 4 0)" fill="hsl(350,50%,74%)"/></g></g>`;

  function flower(h, s) {
    let o = `<g transform="scale(${s})">`;
    for (let a = 0; a < 8; a++) o += `<ellipse cy="-7" rx="3.4" ry="7.5" transform="rotate(${a * 45})" fill="hsl(${h},50%,72%)"/>`;
    for (let a = 0; a < 6; a++) o += `<ellipse cy="-4" rx="2.6" ry="4.8" transform="rotate(${a * 60 + 20})" fill="hsl(${h},58%,83%)"/>`;
    return o + `<circle r="3" fill="#e3b04b"/></g>`;
  }

  // One plant = one topic. fresh 0..1 = memory; strength = how much it was studied.
  function plant(t, x, y, hue, k, isNext, cls) {
    const r = t.fresh, st = Math.min(t.strength, 12);
    const size = 46 + st * 7;                          // taller = studied more
    const dir = k % 2 ? 1 : -1, bend = (1 - r) * size * .5 * dir;   // forgetting = leaning
    const tx = x + bend, ty = y - size * (1 - (1 - r) * .25);
    const hu = 40 + r * 100, col = `hsl(${hu},${22 + r * 14}%,${r < .15 ? 38 : 33 + r * 6}%)`, lc = `hsl(${hu},${26 + r * 16}%,${r < .15 ? 44 : 38 + r * 10}%)`;
    const bz = s => [(1 - s) * (1 - s) * x + 2 * (1 - s) * s * (x + bend * .3) + s * s * tx, (1 - s) * (1 - s) * y + 2 * (1 - s) * s * (y - size * .65) + s * s * ty];
    let o = `<path d="M${x},${y} Q${x + bend * .3},${y - size * .65} ${tx},${ty}" stroke="${col}" stroke-width="${2 + st * .13}" fill="none" stroke-linecap="round"/>`;
    const L = r < .15 ? 0 : 2 + Math.min(4, Math.floor(t.strength / 3));
    for (let j = 0; j < L; j++) {
      const [px, py] = bz((j + 1) / (L + 1) * .85 + .1), ra = -35 + (1 - r) * 95, ang = j % 2 ? 180 - ra : ra;
      o += `<g transform="translate(${px},${py}) rotate(${ang}) scale(${.8 + .5 * r})"><path d="${LEAF}" fill="${lc}"/><path d="M2,0 L21,0" stroke="#fff" stroke-opacity=".35" stroke-width=".8"/></g>`;
    }
    if (r > .6) o += `<g transform="translate(${tx},${ty})">${flower(hue, .75 + .5 * (r - .6) / .4)}</g>`;
    else if (r > .4) o += `<g transform="translate(${tx},${ty}) rotate(${bend * .5})"><path d="M0,0 C-5,-4 -4,-12 0,-17 C4,-12 5,-4 0,0Z" fill="hsl(${hue},45%,64%)"/><path d="M-3,0 Q0,-6 3,0Z" fill="${lc}"/></g>`;
    else if (r > .15) o += `<g transform="translate(${tx},${ty}) rotate(160)"><path d="M0,0 C-5,-4 -4,-11 0,-14 C4,-11 5,-4 0,0Z" fill="hsl(${hue},12%,62%)"/></g>`;

    const pct = Math.round(r * 100);
    let g = `<g class="pl" data-id="${t.id}"><title>${esc(t.name)}: ${pct}% fresh, strength ${t.strength.toFixed(1)}</title>`;
    if (isNext) g += `<circle class="ring" cx="${x}" cy="${y - size / 2}" r="${size / 2 + 26}" fill="url(#gl)"/>`;
    g += `<rect x="${x - 30}" y="${y - size - 30}" width="60" height="${size + 52}" fill="transparent"/><ellipse cx="${x}" cy="${y + 1}" rx="13" ry="3" fill="#000" opacity=".22"/>` +
      `<g class="${cls}" style="transform-origin:${x}px ${y}px;animation-delay:${k * .12}s"><g class="sw" style="transform-origin:${x}px ${y}px;--a:${(.5 + r * 2).toFixed(1)}deg;animation-delay:-${k * 1.3}s">${o}</g></g>`;
    if (isNext) g += `<g transform="translate(${tx},${ty - 26})"><path class="bob" d="M0,-9 C5,-3 6,0 0,5 C-6,0 -5,-3 0,-9Z" fill="#5fa8cf"/></g>`;
    return g + "</g>";
  }

  window.renderGarden = function (el, D, opts) {
    opts = opts || {};
    const subs = D.subjects, H = D.health, tier = H > .66 ? 0 : H > .4 ? 1 : 2, C = PAL[tier];
    const rows = Math.max(1, Math.ceil(subs.length / 3)), Ht = 130 + rows * 216;
    const first = !window._gardenSeen; window._gardenSeen = true;
    const nextId = D.next ? D.next.id : null;

    let g = `<svg viewBox="0 0 800 ${Ht}" role="img" aria-label="Your study garden. Each plant is a topic and its health shows how well you remember it."><defs>` +
      `<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C[0]}"/><stop offset=".25" stop-color="${C[1]}"/></linearGradient>` +
      `<radialGradient id="sg"><stop offset="0" stop-color="#fff2b8" stop-opacity=".85"/><stop offset="1" stop-color="#fff2b8" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="gl"><stop offset="0" stop-color="#ffe08a" stop-opacity=".6"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></radialGradient>` +
      `<linearGradient id="tr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cf8d68"/><stop offset="1" stop-color="#a5603d"/></linearGradient>` +
      `<filter id="bl"><feGaussianBlur stdDeviation="3"/></filter></defs><rect width="800" height="${Ht}" fill="url(#sk)"/>`;

    if (tier < 2) g += `<g class="sun" style="transform-origin:690px 70px"><circle cx="690" cy="70" r="${tier ? 60 : 85}" fill="url(#sg)"/><circle cx="690" cy="70" r="${tier ? 14 : 17}" fill="#f4d77f"/></g>`;
    [[150, 50, .8], [430, 36, .7], [600, 84, .75]].slice(0, tier + 1).forEach(c => g += cloud(c[0], c[1], tier == 2 ? c[2] + .2 : c[2]));
    if (tier == 2) for (let i = 0; i < 16; i++) g += `<line class="rn" x1="${i * 50 + 10}" y1="60" x2="${i * 50 + 7}" y2="72" stroke="#7fa0b8" stroke-opacity=".55" stroke-width="1.5" style="animation-delay:-${(i * .15).toFixed(2)}s"/>`;
    g += `<path d="M0,140 Q150,95 300,128 T620,118 T800,110 L800,${Ht} L0,${Ht}Z" fill="${C[2]}"/>` +
         `<path d="M0,158 Q200,125 420,152 T800,140 L800,${Ht} L0,${Ht}Z" fill="${C[3]}"/>` +
         `<path d="M0,176 Q220,152 430,172 T800,164 L800,${Ht} L0,${Ht}Z" fill="${C[4]}"/>`;
    if (tier == 0) g += bfly(300, 185, 0) + bfly(560, 200, 3);

    subs.forEach((s, i) => {
      const x0 = 20 + (i % 3) * 260, y0 = 130 + Math.floor(i / 3) * 216, ts = s.topics.slice(0, 5), hue = HUE[i % 5];
      g += `<rect x="${x0 + 6}" y="${y0 + 146}" width="228" height="42" rx="10" fill="url(#tr)"/><rect x="${x0 + 6}" y="${y0 + 146}" width="228" height="4" rx="2" fill="#fff" opacity=".2"/>` +
           `<ellipse cx="${x0 + 120}" cy="${y0 + 148}" rx="114" ry="9" fill="#4a3426"/>`;
      [x0 + 22, x0 + 218, x0 + 42, x0 + 198].slice(0, Math.min(4, s.late)).forEach(x => g += weed(x, y0 + 151));
      ts.forEach((t, k) => {
        const cls = first ? "grow" : (opts.popId == t.id ? "pop" : "");
        g += plant(t, x0 + 240 * (k + .5) / ts.length, y0 + 150, hue, k, t.id == nextId && t.fresh < .7, cls);
      });
      g += `<text x="${x0 + 120}" y="${y0 + 174}" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.6" font-family="system-ui,sans-serif" fill="#fff4e6">${esc(s.name.toUpperCase())}${s.late ? `<tspan fill="#ffd9a8" font-weight="500"> · ${s.late} LATE</tspan>` : ""}</text>`;
      ts.forEach((t, k) => {
        const x = x0 + 240 * (k + .5) / ts.length;
        g += `<text x="${x}" y="${y0 + 203}" text-anchor="middle" font-size="10" font-family="system-ui,sans-serif" fill="#1f3d27">${esc(t.name.length > 17 ? t.name.slice(0, 16) + '…' : t.name)}</text>` +
             `<text x="${x}" y="${y0 + 214}" text-anchor="middle" font-size="9" font-family="system-ui,sans-serif" fill="#35553d" opacity=".8">${Math.round(t.fresh * 100)}%</text>`;
      });
    });
    g += `<rect width="800" height="${Ht}" fill="#000" opacity=".03" pointer-events="none"/></svg>`;
    el.innerHTML = g;
    el.querySelectorAll(".pl").forEach(p => p.onclick = () => opts.onPlant && opts.onPlant(+p.dataset.id));
  };

  window.highlightStudyNext = function (el) {
    const ring = el.querySelector(".ring");
    if (ring) {
      ring.scrollIntoView({ behavior: "smooth", block: "center" });
      ring.style.opacity = "1";
    }
  };
})();
