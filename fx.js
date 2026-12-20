(() => {
  "use strict";

  const T = {
    intro: 700,      // arvaus näkyy ennen ensimmäistä kääntöä
    flipSlow: 800,   // kääntöjen väli niin kauan kuin kaikki on osunut
    flipFast: 280,   // kääntöjen väli ensimmäisen hudin jälkeen
    face: 150,       // käännön alusta siihen, kun uusi numero näkyy (ääni)
    preTense: 450,   // 3. käännöstä jännitysjakson alkuun
    tense: 2400,     // viimeisen laatan jännitysjakso
    settle: 650,     // viimeisestä käännöstä tuloslohkoon
    countDelay: 300, // tuloslohkosta pistelaskurin alkuun
    count: 900,      // pistelaskurin kesto
    btnFocus: 520,   // tuloslohkosta napin kohdistukseen
    wave2: 450,      // täysosuman toinen hiukkasaalto
  };

  const COLORS = ["#22e3ff", "#a25bff", "#f4f7ff", "#9ff4ff", "#cfa8ff"];
  const GLOW_LO = "0 0 14px 0 rgba(34,227,255,.25), 0 0 0 0 rgba(162,91,255,0)";
  const GLOW_HI = "0 0 36px 6px rgba(34,227,255,.95), 0 0 90px 14px rgba(162,91,255,.6)";

  const rnd = (a, b) => a + Math.random() * (b - a);
  const sfx = (name) => { try { window.SFX?.play(name); } catch {  } };
  const digits = (n) => String(Math.trunc(Math.abs(Number(n) || 0))).padStart(4, "0").slice(-4);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  let active = null;

  function cancel() {
    const st = active;
    if (!st) return;
    active = null;
    st.timers.forEach(clearTimeout);
    st.timers.clear();
    cancelAnimationFrame(st.raf);
    cancelAnimationFrame(st.countRaf);
    st.cv?.remove();
    st.cv = null;
    if (st.onKey) document.removeEventListener("keydown", st.onKey);
    st.unskip?.();
    if (st.tense) sfx("tenseStop");
    st.root.classList.remove("rv-tense");
  }

  function burst(st, layer, cx, cy, count, power, sparksOnly) {
    if (st !== active) return;
    if (!st.cv) {
      const cv = el("canvas", "rv-canvas");
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = layer.clientWidth, h = layer.clientHeight;
      cv.width = Math.max(1, Math.round(w * dpr));
      cv.height = Math.max(1, Math.round(h * dpr));
      layer.append(cv);
      const ctx = cv.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = "round";
      st.cv = cv;
      st.parts = [];
      let last = performance.now();
      const step = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        ctx.clearRect(0, 0, w, h);
        st.parts = st.parts.filter((p) => (p.life += dt) < p.ttl);
        for (const p of st.parts) {
          const drag = Math.pow(p.drag, dt * 60);
          p.vx *= drag;
          p.vy = p.vy * drag + p.g * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          const alpha = Math.min(1, (p.ttl - p.life) / (p.ttl * 0.35));
          if (p.spark) {
            ctx.globalCompositeOperation = "lighter";
            ctx.strokeStyle = p.color;
            const tx = p.x - p.vx * 0.035, ty = p.y - p.vy * 0.035;
            ctx.globalAlpha = alpha * 0.3;
            ctx.lineWidth = p.size * 3;
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tx, ty); ctx.stroke();
            ctx.globalAlpha = alpha;
            ctx.lineWidth = p.size;
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tx, ty); ctx.stroke();
          } else {
            ctx.globalCompositeOperation = "source-over";
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.scale(1, Math.cos(p.rot * 1.7 + p.size));
            ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
            ctx.restore();
          }
        }
        if (st.parts.length) st.raf = requestAnimationFrame(step);
        else { cv.remove(); st.cv = null; }
      };
      st.raf = requestAnimationFrame(step);
    }
    for (let i = 0; i < count; i++) {
      const spark = sparksOnly || Math.random() < 0.4;
      const ang = Math.random() * Math.PI * 2;
      const speed = power * rnd(0.25, 1);
      st.parts.push({
        x: cx + rnd(-30, 30), y: cy + rnd(-14, 14),
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed * 0.85 - power * 0.22,
        g: spark ? 420 : 1000,
        drag: spark ? 0.94 : 0.96,
        rot: rnd(0, 6.28), vr: rnd(-9, 9),
        size: spark ? rnd(1.6, 3.2) : rnd(4, 8),
        color: COLORS[i % COLORS.length],
        life: 0, ttl: spark ? rnd(0.6, 1.2) : rnd(1.6, 2.8),
        spark,
      });
    }
  }

  function flash(layer, cx, cy) {
    const f = el("div", "rv-flash");
    f.style.background =
      `radial-gradient(circle at ${cx}px ${cy}px, #fff 0%, rgba(34,227,255,.85) 32%, rgba(162,91,255,.35) 70%, rgba(162,91,255,0) 100%)`;
    layer.append(f);
    f.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 650, easing: "ease-out" }).onfinish = () => f.remove();
  }

  function rings(layer, cx, cy) {
    const size = Math.hypot(layer.clientWidth, layer.clientHeight) * 1.1;
    ["#22e3ff", "#a25bff", "#f4f7ff"].forEach((color, i) => {
      const r = el("div", "rv-ring");
      r.style.left = `${cx}px`;
      r.style.top = `${cy}px`;
      r.style.borderColor = color;
      r.style.boxShadow = `0 0 26px ${color}, inset 0 0 26px ${color}`;
      layer.append(r);
      r.animate(
        [
          { width: "40px", height: "40px", opacity: 0.95 },
          { width: `${size}px`, height: `${size}px`, opacity: 0 },
        ],
        { duration: 1100, delay: i * 150, easing: "cubic-bezier(.15,.7,.3,1)", fill: "both" }
      ).onfinish = () => r.remove();
    });
  }

  function shake(node) {
    const kf = [{ transform: "translate(0,0)" }];
    for (let i = 1; i < 9; i++) {
      const amp = 14 * (1 - i / 9);
      kf.push({ transform: `translate(${rnd(-amp, amp)}px, ${rnd(-amp, amp)}px)` });
    }
    kf.push({ transform: "translate(0,0)" });
    node.animate(kf, { duration: 480, easing: "linear" });
  }

  function run(opts) {
    cancel();
    const root = opts.root;
    const st = { root, timers: new Set(), raf: 0, countRaf: 0, cv: null, parts: [], onKey: null, tense: false, ready: false, skip: false, waiters: new Set(), unskip: null };
    active = st;
    return new Promise((resolve) => {
      play(st, opts, resolve).catch((err) => {
        console.error("Reveal:", err);
        if (st === active) { cancel(); resolve(); }
      });
    });
  }

  async function play(st, { root, guess, year, points, song, isLast, onScore, diff }, resolve) {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const k = calm ? 0.5 : 1;
    const later = (ms, fn) => {
      const id = setTimeout(() => { st.timers.delete(id); if (st === active) fn(); }, ms * k);
      st.timers.add(id);
    };
    const wait = (ms) => st.skip ? Promise.resolve() : new Promise((res) => {
      const done = () => { st.waiters.delete(done); res(); };
      st.waiters.add(done);
      later(ms, done);
    });

    const t0 = performance.now();
    const skip = () => {
      if (st !== active || st.skip || performance.now() - t0 < 250) return;
      st.skip = true;
      [...st.waiters].forEach((fn) => fn());
    };
    const skipKey = (e) => {
      if (e.key !== "Enter" || e.repeat) return;
      e.preventDefault();
      skip();
    };
    document.addEventListener("keydown", skipKey);
    root.addEventListener("click", skip);
    st.unskip = () => {
      document.removeEventListener("keydown", skipKey);
      root.removeEventListener("click", skip);
      st.unskip = null;
    };

    const g = digits(guess), y = digits(year);
    if (!Number.isFinite(diff)) diff = Math.abs(guess - year);
    points = Math.max(0, Math.round(Number(points) || 0));
    const tier = diff === 0 ? "perfect" : diff <= 2 ? "close" : diff <= 9 ? "ok" : "far";

    [...root.classList].forEach((c) => c.startsWith("rv-") && root.classList.remove(c));
    root.classList.add("reveal");

    const tiles = [...g].map((ch, i) => {
      const tile = el("div", "rv-tile");
      tile.style.setProperty("--i", i);
      const flipper = el("div", "rv-flip");
      flipper.append(el("span", "rv-face rv-front", ch), el("span", "rv-face rv-back", y[i]));
      tile.append(flipper);
      return tile;
    });
    const row = el("div", "rv-tiles");
    row.setAttribute("aria-hidden", "true");
    row.append(...tiles);
    const head = el("div", "rv-head");
    head.append(el("div", "rv-label", t("rvLabel")), row);

    const headline = el("div", "rv-headline", {
      perfect: t("rvPerfect"),
      close: t("rvClose"),
      ok: t("rvOk", { n: diff }),
      far: t("rvFar"),
    }[tier]);
    const pts = el("div", "rv-points", "+0 p");
    const stats = el("div", "rv-line");
    const end = (label, value, accent) => {
      const box = el("div", "rv-end" + (accent ? " rv-accent" : ""));
      box.append(el("small", null, label), el("b", null, value));
      return box;
    };
    const gap = el("div", "rv-gap");
    gap.append(el("span", null, diff === 0 ? t("rvZero") : t(guess > year ? "rvOver" : "rvUnder", { n: diff })));
    stats.append(end(t("rvYours"), String(guess)), gap, end(t("rvReleased"), String(year), true));
    const songBox = el("div", "rv-song");
    songBox.append(el("strong", null, song?.title ?? ""), el("span", null, song?.artist ?? ""));
    const btn = el("button", "rv-btn");
    btn.type = "button";
    btn.append(el("span", null, isLast ? t("showResult") : t("next")), el("kbd", null, "Enter"));
    const result = el("div", "rv-result");
    result.append(headline, pts, stats, songBox, btn);

    const stage = el("div", "rv-stage");
    stage.append(head, result);
    const fxLayer = el("div", "rv-fx");
    root.replaceChildren(el("div", "rv-vig"), stage, fxLayer);

    const shift = (result.offsetHeight + (parseFloat(getComputedStyle(stage).rowGap) || 0)) / 2;
    head.style.setProperty("--rv-shift", `${shift}px`);

    const flip = (tile, hit) => {
      tile.classList.add("rv-flipped", hit ? "rv-hit" : "rv-miss");
      if (!st.skip) later(T.face, () => sfx(hit ? "flipHit" : "flipMiss"));
    };

    const suspense = async (tile) => {
      const dur = T.tense * k;
      st.tense = true;
      sfx("tenseStart");
      root.classList.add("rv-tense");
      tile.classList.add("rv-armed");
      const glow = [];
      for (let t = 0, gap = 0.2, on = false; t < 0.985; t += gap, gap = Math.max(0.035, gap * 0.8), on = !on) {
        glow.push({ offset: t, boxShadow: on ? GLOW_HI : GLOW_LO });
      }
      glow.push({ offset: 1, boxShadow: GLOW_HI });
      const anims = [tile.querySelector(".rv-front").animate(glow, { duration: dur, easing: "linear" })];
      if (!calm) {
        const kf = [];
        for (let j = 0; j <= 48; j++) {
          const amp = 0.8 + 5.2 * Math.pow(j / 48, 2);
          kf.push({ transform: `translate(${rnd(-amp, amp)}px, ${rnd(-amp, amp)}px) rotate(${rnd(-amp, amp) * 0.3}deg) scale(${1 + (j / 48) * 0.05})` });
        }
        anims.push(tile.animate(kf, { duration: dur, easing: "linear" }));
      }
      await wait(T.tense);
      anims.forEach((a) => a.cancel());
      tile.classList.remove("rv-armed");
      root.classList.remove("rv-tense");
      st.tense = false;
      sfx("tenseStop");
    };

    await wait(T.intro);
    let streak = true;
    for (let i = 0; i < 4; i++) {
      const hit = g[i] === y[i];
      if (i === 3 && streak) {
        await wait(T.preTense);
        if (!st.skip) await suspense(tiles[i]);
      } else if (i > 0) {
        await wait(streak ? T.flipSlow : T.flipFast);
      }
      flip(tiles[i], hit);
      streak = streak && hit;
    }
    await wait(T.settle);
    st.unskip?.();
    const fast = st.skip;

    const finish = () => {
      if (st !== active) return;
      cancel();
      resolve();
    };
    st.onKey = (e) => {
      if (e.key !== "Enter") return;
      const t = e.target;
      if (t !== btn && t?.closest?.("button, a, input, select, textarea")) return;
      e.preventDefault();
      if (st.ready && !e.repeat) finish();
    };
    document.addEventListener("keydown", st.onKey);
    btn.addEventListener("click", finish);

    const rr = root.getBoundingClientRect(), tr = row.getBoundingClientRect();
    const cx = tr.left + tr.width / 2 - rr.left;
    const cy = tr.top + tr.height / 2 - rr.top - shift;

    root.classList.add(`rv-t-${tier}`);
    stage.classList.add("rv-show");
    sfx(tier);

    if (!calm && tier === "perfect") {
      const power = Math.max(520, Math.max(root.clientWidth, root.clientHeight) * 1.25);
      flash(fxLayer, cx, cy);
      rings(fxLayer, cx, cy);
      shake(stage);
      burst(st, fxLayer, cx, cy, 170, power, false);
      later(T.wave2, () => burst(st, fxLayer, cx, cy, 110, power * 0.8, false));
    } else if (!calm && tier === "close") {
      burst(st, fxLayer, cx, cy, 34, 520, true);
    }

    later(T.btnFocus, () => btn.focus({ preventScroll: true }));
    later(fast ? 0 : tier === "perfect" ? T.countDelay + 150 : T.countDelay, () => {
      try { onScore?.(); } catch (err) { console.error(err); }
      if (points > 0 && !fast) sfx("count");
      const done = () => { pts.textContent = `+${points} p`; pts.classList.add("rv-done"); st.ready = true; };
      if (calm || fast || points === 0) return done();
      const c0 = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - c0) / T.count);
        if (p >= 1) return done();
        pts.textContent = `+${Math.round(points * (1 - Math.pow(1 - p, 3)))} p`;
        st.countRaf = requestAnimationFrame(tick);
      };
      st.countRaf = requestAnimationFrame(tick);
    });
  }

  window.Reveal = { run, cancel, timings: T };
})();
