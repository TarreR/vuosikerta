(() => {
  const ROUNDS = 5;
  const MIN_YEAR = 1960;
  const MAX_YEAR = new Date().getFullYear();
  const MAX_POINTS = 1000;
  const POINTS_PER_YEAR = 100; // vuosiarvaus: jokainen vuosi ohi vähentää tämän verran
  const SONG_POINTS = [1000, 600, 300]; // biisiarvaus: pisteet 1., 2. ja 3. yrityksellä
  const START_AT = 30; // sekuntia, ohitetaan videoiden alkutekstit

  const MODES = {
    daily: { type: "year", pack: null, name: "Daily" },
    global: { type: "year", pack: "global", name: "Global" },
    suomi: { type: "year", pack: "suomi", name: "Suomi" },
    video: { type: "song", pack: null, name: "Mykkä video", nameKey: "videoName" },
  };

  const $ = (id) => document.getElementById(id);
  const sfx = (name) => window.SFX?.play(name);
  const views = ["startView", "guessView", "songView", "resultView", "endView"];
  const visible = (id) => !$(id).hidden;
  const inRound = () => visible("guessView") || visible("songView");
  const show = (name) => {
    views.forEach((v) => ($(v).hidden = v !== name));
    $("hud").hidden = name === "startView";
    $("streak").hidden = name !== "startView";
    $("lang").hidden = name !== "startView";
    $("dots").hidden = name === "startView";
    if (!inRound()) $("failBox").hidden = true;
    document.body.classList.toggle("idle", name === "startView" || name === "endView");
  };

  let modeId = "global";
  let mode = MODES.global;
  let draw = () => null;
  let round = 0;
  let total = 0;
  let current = null;
  let history = [];
  let busy = false;
  let silent = false;
  let volume = Number(localStorage.getItem("vuosikerta.volume") ?? 100);
  let fxVolume = Number(localStorage.getItem("vuosikerta.fxvolume") ?? 100);
  let muted = false;

  // päivämäärät, satunnaisuus ja daily
  const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki" }).format(new Date());
  const dayBefore = (d) => new Date(Date.parse(d + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);

  function seeded(text) {
    let h = 2166136261;
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    let a = h >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const shuffle = (a, rnd = Math.random) => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const loadDaily = () => {
    try {
      return JSON.parse(localStorage.getItem("vuosikerta.daily")) || {};
    } catch {
      return {};
    }
  };
  const streakNow = (d = loadDaily()) => (d.last === today() || d.last === dayBefore(today()) ? d.streak || 0 : 0);
  function recordDaily(score) {
    const d = loadDaily();
    const t = today();
    if (d.last === t) return;
    const streak = d.last === dayBefore(t) ? (d.streak || 0) + 1 : 1;
    localStorage.setItem("vuosikerta.daily", JSON.stringify({ last: t, streak, score }));
  }

  const poolFor = (m) => {
    const seen = new Set();
    return window.SONGS.filter((s) => (!m.pack || s.pack === m.pack) && !seen.has(s.id) && seen.add(s.id));
  };

  function tickDaily() {
    if ($("dailyTimer").hidden) return;
    const [h, m, s] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki", timeStyle: "medium" })
      .format(new Date()).split(":").map(Number);
    const left = 86400 - (h * 3600 + m * 60 + s);
    const pad = (n) => String(n).padStart(2, "0");
    $("dailyTimer").textContent =
      `🔒 ${t("dailyNew")} ${pad(Math.floor(left / 3600))}:${pad(Math.floor(left / 60) % 60)}:${pad(left % 60)}`;
  }
  setInterval(() => {
    if (!visible("startView") || $("dailyTimer").hidden) return;
    if (loadDaily().last !== today()) renderMenu();
    else tickDaily();
  }, 1000);

  function renderMenu() {
    const d = loadDaily();
    $("streakNum").textContent = streakNow(d);
    $("dailyInfo").textContent =
      d.last === today() ? t("dailyDone") : t("dailyInfo");
    const played = d.last === today();
    $("dailyScore").hidden = $("dailyTimer").hidden = !played;
    $("dailyScore").textContent = played ? `${d.score} ${t("pts")}` : "";
    tickDaily();
    document.querySelectorAll(".mode").forEach((b) => {
      const empty = poolFor(MODES[b.dataset.mode]).length < ROUNDS;
      const locked = b.dataset.mode === "daily" && d.last === today();
      b.disabled = !yt || empty || locked;
      b.classList.toggle("done", locked);
      if (b.dataset.mode === "suomi") $("suomiInfo").textContent = empty ? t("soon") : t("suomiInfo");
    });
  }

  // soitin
  let yt = null;
  let errors = 0;
  let failed = false;
  let watch = 0;
  const stage = $("player").parentElement;

  const loadSong = (song) => yt.loadVideoById({ videoId: song.id, startSeconds: START_AT });

  function applyVolume() {
    const level = muted ? 0 : volume;
    const ytLevel = silent ? 0 : level;
    if (yt && yt.setVolume) {
      yt.setVolume(ytLevel);
      ytLevel > 0 ? yt.unMute() : yt.mute();
    }
    window.SFX?.setVolume(fxVolume / 100);
    $("muteBtn").textContent = level === 0 ? "🔇" : level < 50 ? "🔉" : "🔊";
    $("volSlider").value = level;
    $("volVal").textContent = level;
    $("mediaVol").value = level;
    $("mediaVolVal").textContent = level;
    $("fxVol").value = fxVolume;
    $("fxVolVal").textContent = fxVolume;
  }

  function activate(song) {
    stage.classList.remove("live");
    clearInterval(watch);
    errors = 0;
    failed = false;
    $("failBox").hidden = true;
    current = song;
    const t0 = performance.now();
    applyVolume();
    loadSong(song);
    watch = setInterval(() => {
      if (yt.getPlayerState() !== 1 || performance.now() - t0 < 250) return;
      clearInterval(watch);
      stage.classList.add("live");
      $("failBox").hidden = true;
    }, 50);
  }

  function onState(e) {
    if (e.data === YT.PlayerState.PLAYING) errors = 0;
    else if (e.data === YT.PlayerState.ENDED) yt.seekTo(START_AT);
  }

  function onError() {
    if (!inRound()) return;
    if (++errors > 3) {
      failed = true;
      $("ytLink").href = `https://www.youtube.com/watch?v=${current.id}`;
      $("failBox").hidden = false;
      return;
    }
    setTimeout(() => {
      if (!inRound()) return;
      current = draw();
      loadSong(current);
    }, [1000, 2500, 5000][errors - 1]);
  }

  function retry() {
    failed = false;
    errors = 0;
    $("failBox").hidden = true;
    loadSong(current);
    applyVolume();
  }

  window.onYouTubeIframeAPIReady = () => {
    const player = new YT.Player("player", {
      playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1 },
      events: {
        onReady: () => {
          yt = player;
          renderMenu();
        },
        onStateChange: onState,
        onError,
      },
    });
  };

  // vuoden valinta
  const slider = $("yearSlider");
  const yearOut = $("yearOut");
  const renderYear = (str) =>
    yearOut.replaceChildren(
      ...[...String(str)].map((ch) => {
        const b = document.createElement("span");
        b.className = ch === "_" ? "digit empty" : "digit";
        b.textContent = ch;
        return b;
      })
    );
  slider.min = MIN_YEAR;
  slider.max = MAX_YEAR;
  let typed = "";
  let typedTimer = 0;
  let shownYear = 0;

  function setYear(y, quiet) {
    y = Math.min(MAX_YEAR, Math.max(MIN_YEAR, y));
    const changed = shownYear !== y || yearOut.textContent !== String(y);
    shownYear = y;
    slider.value = y;
    renderYear(y);
    yearOut.classList.remove("typing");
    if (changed && !quiet) {
      sfx("tick");
      yearOut.classList.remove("bump");
      void yearOut.offsetWidth;
      yearOut.classList.add("bump");
    }
  }
  const stepYear = (d) => {
    clearTyped();
    setYear(Number(slider.value) + d);
  };
  function clearTyped() {
    typed = "";
    clearTimeout(typedTimer);
    yearOut.classList.remove("typing");
    renderYear(shownYear || slider.value);
  }
  function typeDigit(d) {
    typed += d;
    sfx("tick");
    clearTimeout(typedTimer);
    if (typed.length === 4) {
      const y = Number(typed);
      typed = "";
      setYear(y);
      return;
    }
    renderYear(typed.padEnd(4, "_"));
    yearOut.classList.add("typing");
    typedTimer = setTimeout(clearTyped, 4000);
  }

  // yläpalkki, pallot ja välikortti
  const showScore = () => ($("hudScore").textContent = `Score: ${total} / ${ROUNDS * MAX_POINTS}`);
  function updateDots(reveal = history.length) {
    $("dots").replaceChildren(
      ...Array.from({ length: ROUNDS }, (_, i) => {
        const dot = document.createElement("span");
        dot.className = "dot";
        if (i < reveal) dot.classList.add(history[i].tier);
        else if (i === reveal && i === Math.min(round, history.length)) dot.classList.add("now");
        return dot;
      })
    );
  }
  function updateHud() {
    showScore();
    updateDots();
  }
  function roundCard() {
    const card = $("roundCard");
    const small = document.createElement("small");
    small.textContent = t("round");
    const big = document.createElement("b");
    big.textContent = `${round + 1} / ${ROUNDS}`;
    card.replaceChildren(small, big);
    card.hidden = false;
    card.classList.remove("run");
    void card.offsetWidth;
    card.classList.add("run");
    clearTimeout(roundCard.t);
    roundCard.t = setTimeout(() => (card.hidden = true), 1500);
  }

  // pelin kulku
  const track = (name) => window.goatcounter?.count?.({ path: name, title: name, event: true });

  // arvonta: vuosikymmen, artisti, biisi
  const artistKey = (song) => song.artist.split(/,| & | x | feat/i)[0].trim().toLowerCase();
  const LIGHT = new Set(window.SONG_EN || []);
  const weightOf = (song) => (song.pack === "suomi" && LIGHT.has(song.id) ? 0.35 : 1);

  function balanced(pool, rnd = Math.random) {
    const decades = new Map();
    for (const song of shuffle(pool, rnd)) {
      const dec = Math.floor(song.year / 10);
      if (!decades.has(dec)) decades.set(dec, { artists: new Map(), left: 0, weight: 0 });
      const d = decades.get(dec);
      const key = artistKey(song);
      if (!d.artists.has(key)) d.artists.set(key, { songs: [], sum: 0 });
      const a = d.artists.get(key);
      a.songs.push(song);
      a.sum += weightOf(song);
      d.left++;
    }
    const share = (a) => a.sum / a.songs.length;
    for (const d of decades.values()) for (const a of d.artists.values()) d.weight += share(a);
    const weighted = (keys, weight) => {
      const w = keys.map(weight);
      let r = rnd() * w.reduce((x, y) => x + y, 0);
      for (let i = 0; i < keys.length; i++) if ((r -= w[i]) <= 0) return keys[i];
      return keys[keys.length - 1];
    };
    return () => {
      if (!decades.size) return null;
      const dec = weighted([...decades.keys()], (k) => Math.max(0, decades.get(k).weight));
      const d = decades.get(dec);
      const key = weighted([...d.artists.keys()], (k) => Math.sqrt(d.artists.get(k).songs.length) * share(d.artists.get(k)));
      const a = d.artists.get(key);
      d.weight -= share(a);
      const song = a.songs.pop();
      a.sum -= weightOf(song);
      if (a.songs.length) d.weight += share(a);
      else d.artists.delete(key);
      if (!--d.left) decades.delete(dec);
      return song;
    };
  }

  function drawer(pool, rnd) {
    let next = balanced(pool, rnd);
    return () => next() || (next = balanced(pool, rnd))();
  }

  function startGame(id) {
    const pool = poolFor(MODES[id]);
    if (!yt || pool.length < ROUNDS) return;
    if (id === "daily" && loadDaily().last === today()) return menu();
    track(`start-${id}`);
    window.SFX?.demo(0);
    modeId = id;
    mode = MODES[id];
    draw =
      id === "daily"
        ? drawer(pool.slice().sort((a, b) => (a.id < b.id ? -1 : 1)), seeded(`vuosikerta-${today()}`))
        : drawer(pool);
    round = 0;
    total = 0;
    history = [];
    nextRound();
  }

  function nextRound() {
    if (round >= ROUNDS) return endGame();
    sfx("next");
    roundCard();
    silent = mode.type === "song";
    document.body.classList.toggle("blurred", silent);
    activate(draw());
    updateHud();
    if (mode.type === "song") {
      setupSong();
      show("songView");
      $("songInput").focus();
    } else {
      clearTyped();
      setYear(Math.round((MIN_YEAR + MAX_YEAR) / 2), true);
      show("guessView");
    }
  }

  async function lockGuess() {
    if (busy || !visible("guessView")) return;
    busy = true;
    clearTyped();
    sfx("lock");
    const song = current;
    const guess = Number(slider.value);
    const diff = Math.abs(guess - song.year);
    const points = Math.max(0, MAX_POINTS - diff * POINTS_PER_YEAR);
    total += points;
    history.push({ ...song, guess, points, tier: diff === 0 ? "hit" : diff <= 9 ? "near" : "far" });
    updateDots(history.length - 1);
    round++;
    show("resultView");
    try {
      await window.Reveal.run({
        root: $("resultView"),
        guess,
        year: song.year,
        diff,
        points,
        song: { title: song.title, artist: song.artist },
        isLast: round >= ROUNDS,
        onScore: updateHud,
      });
    } finally {
      busy = false;
    }
    nextRound();
  }

  function endGame() {
    track(`done-${modeId}`);
    stage.classList.remove("live");
    clearInterval(watch);
    yt.pauseVideo();
    silent = false;
    document.body.classList.remove("blurred");
    const key = `vuosikerta.best.${modeId}`;
    const best = Math.max(total, Number(localStorage.getItem(key) || 0));
    localStorage.setItem(key, best);
    if (modeId === "daily") recordDaily(total);
    updateHud();
    $("endTitle").textContent = t("gameOver", { mode: mode.nameKey ? t(mode.nameKey) : mode.name });
    $("againBtn").hidden = modeId === "daily";
    $("endScore").textContent = `${total} / ${ROUNDS * MAX_POINTS}`;
    $("endBest").textContent =
      modeId === "daily" ? t("dailyStreak", { n: streakNow() }) : t("best", { n: best });
    const cell = (cls, text) => {
      const el = document.createElement("span");
      el.className = cls;
      el.textContent = text;
      return el;
    };
    const head = document.createElement("li");
    head.className = "el-head";
    head.append(
      cell("el-name", ""),
      cell("el-year", t("colYear")),
      cell("el-guess", mode.type === "song" ? t("colTry") : t("colGuess")),
      cell("el-pts", t("colPts"))
    );
    $("endList").replaceChildren(
      head,
      ...history.map((h) => {
        const li = document.createElement("li");
        li.className = h.tier;
        const guess = mode.type === "song" ? (h.tries ? `${h.tries}.` : "–") : h.guess;
        li.append(
          cell("el-name", `${h.artist} – ${h.title}`),
          cell("el-year", h.year),
          cell("el-guess", guess),
          cell("el-pts", h.points)
        );
        return li;
      })
    );
    show("endView");
  }

  function menu() {
    renderMenu();
    show("startView");
  }

  function quit() {
    window.Reveal?.cancel();
    busy = false;
    stage.classList.remove("live");
    clearInterval(watch);
    yt.pauseVideo();
    silent = false;
    document.body.classList.remove("blurred");
    $("roundCard").hidden = true;
    menu();
  }

  // mykkä video
  const norm = (s) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const artistsOf = (song) => song.artist.split(/\s+(?:ft\.|feat\.|&)\s+|,\s*/).map(norm).filter(Boolean);
  const labelOf = (s) => `${s.artist} – ${s.title}`;
  let tries = [];

  const splitArtists = (text) => text.split(/\s+(?:ft\.|feat\.|&)\s+|,\s*/).map(norm).filter(Boolean);
  function judge(text) {
    const t = norm(text);
    const picked = window.SONGS.find((s) => norm(labelOf(s)) === t);
    const mine = artistsOf(current);
    const title = norm(current.title);
    let correct, artistOk;
    if (picked) {
      correct = picked.id === current.id;
      artistOk = artistsOf(picked).some((a) => mine.includes(a));
    } else if (text.includes(" – ")) {
      const [artistPart, ...rest] = text.split(" – ");
      artistOk = splitArtists(artistPart).some((a) => mine.includes(a));
      correct = artistOk && norm(rest.join(" – ")) === title;
    } else {
      correct = t === title || (title.length >= 4 && t.includes(title));
      artistOk = mine.some((a) => t.includes(a));
    }
    return { text: picked ? null : text, picked, correct, artistOk: correct || artistOk };
  }

  function renderTry(r) {
    const li = document.createElement("li");
    li.className = r.correct ? "ok" : r.artistOk ? "artist-ok" : "wrong";
    const green = (text) => {
      const a = document.createElement("span");
      a.className = "try-artist";
      a.textContent = text;
      return a;
    };
    if (r.picked) {
      li.append(green(r.picked.artist), ` – ${r.picked.title}`);
    } else if (r.artistOk && !r.correct) {
      const name = current.artist
        .split(/\s+(?:ft\.|feat\.|&)\s+|,\s*/)
        .find((n) => r.text.toLowerCase().includes(n.toLowerCase()));
      const at = name ? r.text.toLowerCase().indexOf(name.toLowerCase()) : -1;
      if (at < 0) li.append(green(r.text));
      else li.append(r.text.slice(0, at), green(r.text.slice(at, at + name.length)), r.text.slice(at + name.length));
    } else {
      li.textContent = r.text;
    }
    $("tries").append(li);
  }

  const BLUR_STEPS = [
    { blur: 18, zoom: 1.7 },
    { blur: 10, zoom: 1.35 },
    { blur: 4, zoom: 1.12 },
  ];
  function setBlurStep(i) {
    const step = BLUR_STEPS[Math.min(i, BLUR_STEPS.length - 1)];
    document.body.style.setProperty("--blur", `${step.blur}px`);
    document.body.style.setProperty("--zoom", step.zoom);
  }

  const triesLeftText = () => {
    const left = SONG_POINTS.length - tries.length;
    $("triesLeft").textContent = t(left === 1 ? "tryLeft" : "triesLeft", { n: left, p: SONG_POINTS[tries.length] });
  };

  function guessFx(cls) {
    document.body.classList.remove("fx-wrong", "fx-artist");
    void document.body.offsetWidth;
    document.body.classList.add(cls);
    clearTimeout(guessFx.t);
    guessFx.t = setTimeout(() => document.body.classList.remove(cls), 900);
  }

  function setupSong() {
    hideSuggest();
    tries = [];
    $("tries").replaceChildren();
    $("songAnswer").hidden = true;
    $("songForm").hidden = false;
    $("songInput").value = "";
    setBlurStep(0);
    triesLeftText();
  }

  function submitSong(e) {
    e.preventDefault();
    const text = $("songInput").value.trim();
    if (!text || !visible("songView") || $("songForm").hidden) return;
    const r = judge(text);
    tries.push(r);
    renderTry(r);
    $("songInput").value = "";
    hideSuggest();
    if (r.correct) return finishSong(true);
    if (tries.length >= SONG_POINTS.length) return finishSong(false);
    sfx(r.artistOk ? "flipHit" : "flipMiss");
    guessFx(r.artistOk ? "fx-artist" : "fx-wrong");
    setBlurStep(tries.length);
    triesLeftText();
  }

  function finishSong(ok) {
    const points = ok ? SONG_POINTS[tries.length - 1] : 0;
    total += points;
    history.push({
      ...current,
      points,
      tries: ok ? tries.length : 0,
      tier: !ok ? "far" : tries.length === 1 ? "hit" : "near",
    });
    round++;
    silent = false;
    document.body.classList.remove("blurred");
    applyVolume();
    updateHud();
    sfx(!ok ? "far" : tries.length === 1 ? "perfect" : "close");
    $("songVerdict").textContent = ok ? t("correct") : t("missed");
    $("songVerdict").className = ok ? "ok" : "wrong";
    $("songTitle").textContent = current.title;
    $("songArtist").textContent = `${current.artist} · ${current.year}`;
    $("songPoints").textContent = `+${points} p`;
    $("songNext").textContent = round >= ROUNDS ? t("showResult") : t("next");
    $("songForm").hidden = true;
    $("songAnswer").hidden = false;
    $("songNext").focus();
  }

  // biisihaku
  const INDEX = [...new Set([...window.SONGS.map(labelOf), ...(window.SONG_INDEX || [])])]
    .sort((a, b) => a.localeCompare(b, "fi"))
    .map((label) => ({ label, n: norm(label) }));
  const suggestBox = $("suggest");
  let sel = -1;

  function hideSuggest() {
    suggestBox.hidden = true;
    sel = -1;
  }
  function markSel() {
    [...suggestBox.children].forEach((li, i) => li.classList.toggle("sel", i === sel));
    suggestBox.children[sel]?.scrollIntoView({ block: "nearest" });
  }
  function showSuggest() {
    const words = norm($("songInput").value).split(" ").filter(Boolean);
    if (!words.length) return hideSuggest();
    const hits = [];
    for (const e of INDEX) {
      if (words.every((w) => e.n.includes(w))) hits.push(e);
      if (hits.length >= 400) break;
    }
    const q = words.join(" ");
    hits.sort((a, b) => b.n.startsWith(q) - a.n.startsWith(q));
    suggestBox.replaceChildren(
      ...hits.slice(0, 80).map((e) => {
        const li = document.createElement("li");
        const at = e.label.indexOf(" – ");
        const artist = document.createElement("b");
        artist.textContent = at < 0 ? e.label : e.label.slice(0, at);
        li.append(artist, at < 0 ? "" : e.label.slice(at));
        li.dataset.label = e.label;
        return li;
      })
    );
    sel = -1;
    suggestBox.hidden = !hits.length;
    suggestBox.scrollTop = 0;
  }
  function pick(label) {
    $("songInput").value = label;
    hideSuggest();
    $("songForm").requestSubmit();
  }
  $("songInput").addEventListener("input", showSuggest);
  $("songInput").addEventListener("keydown", (e) => {
    const n = suggestBox.hidden ? 0 : suggestBox.children.length;
    if (e.key === "ArrowDown" && n) sel = (sel + 1) % n;
    else if (e.key === "ArrowUp" && n) sel = (sel - 1 + n) % n;
    else if (e.key === "Escape") return hideSuggest();
    else if (e.key === "Enter" && sel >= 0) {
      e.preventDefault();
      return pick(suggestBox.children[sel].dataset.label);
    } else return;
    e.preventDefault();
    markSel();
  });
  suggestBox.addEventListener("mousedown", (e) => {
    const li = e.target.closest("li");
    if (!li) return;
    e.preventDefault();
    pick(li.dataset.label);
  });
  $("songInput").addEventListener("blur", () => setTimeout(hideSuggest, 150));

  $("songForm").addEventListener("submit", submitSong);
  $("quitBtn").addEventListener("click", quit);
  const touch = window.matchMedia("(pointer: coarse)");
  yearOut.addEventListener("click", () => touch.matches && lockGuess());
  document.addEventListener("dragstart", (e) => e.preventDefault());
  document.addEventListener("selectstart", (e) => e.target.closest?.("input") || e.preventDefault());
  document.querySelectorAll(".mode, #lang button, #endView button").forEach((b) =>
    b.addEventListener("pointerenter", () => b.disabled || sfx("hover"))
  );
  $("lang").addEventListener("click", (e) => e.target.dataset.lang && window.I18N.set(e.target.dataset.lang));
  document.addEventListener("langchange", renderMenu);
  window.I18N.apply();

  // taustan liukuvat tekstirivit
  const phrase = "NOT VIBE CODED \u00b7 ";
  for (let i = 0; i < 22; i++) {
    const row = document.createElement("div");
    row.textContent = phrase.repeat(24);
    row.style.animationDuration = `${70 + ((i * 37) % 80)}s`;
    row.style.animationDelay = `${-((i * 13) % 60)}s`;
    if (i % 2) row.style.animationDirection = "reverse";
    $("bgtext").append(row);
  }
  $("songNext").addEventListener("click", nextRound);

  // tapahtumat
  slider.addEventListener("input", () => {
    clearTyped();
    setYear(Number(slider.value));
  });
  document.querySelectorAll(".mode").forEach((b) => b.addEventListener("click", () => startGame(b.dataset.mode)));
  $("againBtn").addEventListener("click", () => startGame(modeId));
  $("menuBtn").addEventListener("click", menu);
  $("retryBtn").addEventListener("click", retry);

  let wheelAcc = 0;
  window.addEventListener(
    "wheel",
    (e) => {
      if (!visible("guessView") || e.target.closest?.(".vol")) return;
      e.preventDefault();
      wheelAcc += e.deltaY;
      while (Math.abs(wheelAcc) >= 50) {
        stepYear(wheelAcc < 0 ? 1 : -1);
        wheelAcc -= Math.sign(wheelAcc) * 50;
      }
    },
    { passive: false }
  );

  const volPop = $("volPop");
  const volBox = volPop.parentElement;
  let volTimer = 0;
  const toggleVol = (open) => {
    volPop.hidden = !open;
    $("muteBtn").setAttribute("aria-expanded", String(open));
  };
  volBox.addEventListener("mouseenter", () => {
    clearTimeout(volTimer);
    toggleVol(true);
  });
  volBox.addEventListener("mouseleave", () => {
    volTimer = setTimeout(() => toggleVol(false), 350);
  });
  $("muteBtn").addEventListener("click", () => {
    muted = !muted;
    if (!muted && volume === 0) volume = 50;
    applyVolume();
  });
  const setMedia = (e) => {
    volume = Number(e.target.value);
    muted = false;
    localStorage.setItem("vuosikerta.volume", volume);
    applyVolume();
  };
  $("volSlider").addEventListener("input", setMedia);

  // etusivun äänisäätimet
  $("mediaVol").addEventListener("input", (e) => {
    setMedia(e);
    window.SFX?.demo(volume / 100);
  });
  let fxDemoAt = 0;
  $("fxVol").addEventListener("input", (e) => {
    fxVolume = Number(e.target.value);
    localStorage.setItem("vuosikerta.fxvolume", fxVolume);
    applyVolume();
    if (performance.now() - fxDemoAt > 160) {
      fxDemoAt = performance.now();
      window.SFX?.play("ok");
    }
  });

  function togglePlay() {
    if (!yt || failed) return;
    yt.getPlayerState() === 1 ? yt.pauseVideo() : yt.playVideo();
  }
  $("stage").addEventListener("click", () => {
    if (inRound() || visible("resultView")) togglePlay();
  });

  const isSpace = (e) => e.code === "Space" || e.key === " ";
  const spaceView = () => visible("resultView") || visible("guessView");
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (spaceView() && isSpace(e) && e.target !== $("volSlider")) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) togglePlay();
        return;
      }
      if (!visible("guessView") || e.target === $("volSlider")) return;
      if (/^[0-9]$/.test(e.key)) typeDigit(e.key);
      else if (e.key === "Backspace" && typed) {
        typed = typed.slice(0, -1);
        if (typed) renderYear(typed.padEnd(4, "_"));
        else clearTyped();
      } else if (e.key === "Escape") clearTyped();
      else if (e.key === "ArrowLeft") stepYear(-1);
      else if (e.key === "ArrowRight") stepYear(1);
      else if (e.key === "ArrowDown") stepYear(-5);
      else if (e.key === "ArrowUp") stepYear(5);
      else if (e.key === "Enter") lockGuess();
      else return;
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );
  window.addEventListener(
    "keyup",
    (e) => {
      if (spaceView() && isSpace(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  applyVolume();
  menu();
})();
