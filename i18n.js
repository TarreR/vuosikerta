(() => {
  "use strict";
  const TEXT = {
    fi: {
      title: "Vuosikerta – arvaa musiikkivideon vuosi",
      scoreTitle: "Pisteet / enimmäispisteet",
      volume: "Äänenvoimakkuus",
      volMedia: "Media",
      volFx: "Efektit",
      tapLock: "Napauta vuotta lukitaksesi",
      streakTitle: "Montako päivää peräkkäin olet pelannut Dailyn",
      streak: "päivän putki",
      groupYear: "Arvaa vuosi",
      groupSong: "Arvaa biisi",
      dailyInfo: "Päivän viisi, samat kaikille",
      dailyDone: "✓ Pelattu tänään",
      dailyNew: "Uusi",
      pts: "p",
      failAdblock: "Mainostenesto voi estää toiston.",
      globalInfo: "Maailman hitit",
      suomiInfo: "Kotimaiset videot",
      soon: "Tulossa",
      videoName: "Mykkä video",
      videoInfo: "Pelkkä kuva, ei ääntä",
      year: "Vuosi",
      songPh: "Kirjoita artisti tai kappale",
      guess: "Arvaus",
      next: "Seuraava",
      showResult: "Näytä tulos",
      failTitle: "YouTube-videon toisto epäonnistui",
      openBrowser: "Avaa selaimessa ↗",
      retry: "⟳ Yritä uudelleen",
      again: "Pelaa uudelleen",
      menu: "Valikkoon",
      quit: "Lopeta ja palaa valikkoon",
      round: "Kierros",
      gameOver: "{mode} – peli ohi",
      dailyStreak: "Daily-putki: {n} päivää",
      best: "Paras tuloksesi: {n}",
      colYear: "Oikea",
      colGuess: "Arvaus",
      colTry: "Yritys",
      colPts: "Pisteet",
      triesLeft: "{n} yritystä · {p} p",
      tryLeft: "{n} yritys · {p} p",
      correct: "Oikein!",
      missed: "Ei osunut. Oikea vastaus:",
      rvLabel: "Julkaisuvuosi",
      rvPerfect: "TÄYSOSUMA!",
      rvClose: "Tosi lähellä!",
      rvOk: "{n} vuotta ohi",
      rvFar: "Ei lähelläkään.",
      rvYours: "Arvauksesi",
      rvReleased: "Julkaistu",
      rvOver: "{n} v yli",
      rvUnder: "{n} v alle",
      rvZero: "0 v",
    },
    en: {
      title: "Vuosikerta – guess the year of the music video",
      scoreTitle: "Score / maximum score",
      volume: "Volume",
      volMedia: "Media",
      volFx: "Effects",
      tapLock: "Tap the year to lock it in",
      streakTitle: "How many days in a row you have played the Daily",
      streak: "day streak",
      groupYear: "Guess the year",
      groupSong: "Guess the song",
      dailyInfo: "Today's five, same for everyone",
      dailyDone: "✓ Played today",
      dailyNew: "New in",
      pts: "pts",
      failAdblock: "An ad blocker may block playback.",
      globalInfo: "Hits from around the world",
      suomiInfo: "Finnish videos",
      soon: "Coming soon",
      videoName: "Silent video",
      videoInfo: "Picture only, no sound",
      year: "Year",
      songPh: "Type an artist or a song",
      guess: "Guess",
      next: "Next",
      showResult: "Show result",
      failTitle: "The YouTube video failed to play",
      openBrowser: "Open in browser ↗",
      retry: "⟳ Try again",
      again: "Play again",
      menu: "Menu",
      quit: "Quit to menu",
      round: "Round",
      gameOver: "{mode} – game over",
      dailyStreak: "Daily streak: {n} days",
      best: "Your best: {n}",
      colYear: "Actual",
      colGuess: "Guess",
      colTry: "Try",
      colPts: "Points",
      triesLeft: "{n} tries · {p} pts",
      tryLeft: "{n} try · {p} pts",
      correct: "Correct!",
      missed: "Missed. The answer was:",
      rvLabel: "Release year",
      rvPerfect: "SPOT ON!",
      rvClose: "So close!",
      rvOk: "{n} years off",
      rvFar: "Not even close.",
      rvYours: "Your guess",
      rvReleased: "Released",
      rvOver: "{n} y over",
      rvUnder: "{n} y under",
      rvZero: "0 y",
    },
  };

  let lang = localStorage.getItem("vuosikerta.lang") || (navigator.language?.startsWith("fi") ? "fi" : "en");
  if (!TEXT[lang]) lang = "en";

  window.t = (key, vars = {}) =>
    (TEXT[lang][key] ?? TEXT.fi[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

  function apply() {
    document.documentElement.lang = lang;
    document.title = window.t("title");
    for (const el of document.querySelectorAll("[data-t]")) el.textContent = window.t(el.dataset.t);
    for (const el of document.querySelectorAll("[data-t-title]")) el.title = window.t(el.dataset.tTitle);
    for (const el of document.querySelectorAll("[data-t-ph]")) el.placeholder = window.t(el.dataset.tPh);
    for (const el of document.querySelectorAll("[data-t-aria]")) el.setAttribute("aria-label", window.t(el.dataset.tAria));
    for (const b of document.querySelectorAll("#lang button")) b.classList.toggle("on", b.dataset.lang === lang);
  }

  window.I18N = {
    get lang() { return lang; },
    apply,
    set(next) {
      if (!TEXT[next] || next === lang) return;
      lang = next;
      localStorage.setItem("vuosikerta.lang", lang);
      apply();
      document.dispatchEvent(new Event("langchange"));
    },
  };
})();
