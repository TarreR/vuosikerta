(function () {
  'use strict';

  var MASTER = 0.25;
  var ctx = null, master = null, noiseBuf = null;
  var volume = 1, muted = false;
  var streak = 0, lastHit = 0, lastTick = 0;
  var tense = null;

  var C5 = 523.25;
  var PENTA = [0, 2, 4, 7, 9];
  function semi(base, n) { return base * Math.pow(2, n / 12); }
  function penta(base, i) { return semi(base, PENTA[i % 5] + 12 * Math.floor(i / 5)); }
  function nowMs() { return (window.performance || Date).now(); }

  function level() { return muted ? 0 : MASTER * volume; }

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = level();
      master.connect(ctx.destination);
      var len = ctx.sampleRate | 0, data;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      data = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') {
      var p = ctx.resume();
      if (p && p.catch) p.catch(function () {});
    }
    return true;
  }

  function voice(src, filter, t, dur, peak, o) {
    var g = ctx.createGain(), out = o.out || master, a = Math.min(o.a || 0.004, dur * 0.9);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (filter) { src.connect(filter); filter.connect(g); } else src.connect(g);
    g.connect(out);
    src.onended = function () {
      try { src.disconnect(); g.disconnect(); if (filter) filter.disconnect(); } catch (e) {}
    };
    src.start(t, o.offset || 0);
    src.stop(t + dur + 0.02);
    if (out.srcs) out.srcs.push(src);
  }

  function tone(type, f, t, dur, peak, o) {
    o = o || {};
    var osc = ctx.createOscillator(), filter = null;
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
    if (o.lp) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = o.lp;
    }
    voice(osc, filter, t, dur, peak, o);
  }

  function noise(f, t, dur, peak, o) {
    o = o || {};
    var src = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    src.buffer = noiseBuf;
    src.loop = true;
    filter.type = o.type || 'bandpass';
    filter.Q.value = o.q || 1;
    filter.frequency.setValueAtTime(f, t);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    o.offset = Math.random() * 0.9;
    voice(src, filter, t, dur, peak, o);
  }

  function chime(f, t, dur, peak, out) {
    tone('sine', f, t, dur, peak, { out: out });
    tone('triangle', f, t, dur * 0.6, peak * 0.35, { out: out });
  }

  function stopTense() {
    var s = tense;
    if (!s) return;
    tense = null;
    clearTimeout(s.timer);
    var t = ctx.currentTime;
    s.bus.gain.cancelScheduledValues(t);
    s.bus.gain.setTargetAtTime(0, t, 0.015);
    setTimeout(function () {
      s.srcs.forEach(function (n) { try { n.stop(); } catch (e) {} });
      try { s.bus.disconnect(); } catch (e) {}
    }, 120);
  }

  var sounds = {
    lock: function (t) {
      streak = 0;
      tone('sine', 190, t, 0.18, 1.0, { to: 62 });
      tone('square', 330, t, 0.07, 0.22, { to: 165, lp: 1800 });
      noise(1900, t, 0.035, 0.35);
    },

    tick: function (t) {
      var ms = nowMs();
      if (ms - lastTick < 30) return;
      lastTick = ms;
      tone('triangle', 1500, t, 0.022, 0.13, { to: 1100, a: 0.002 });
    },

    flipHit: function (t) {
      var ms = nowMs();
      if (ms - lastHit > 3000) streak = 0;
      lastHit = ms;
      var f = penta(C5, Math.min(streak++, 12));
      tone('triangle', f * 0.84, t, 0.16, 0.7, { to: f, glide: 0.045 });
      tone('square', f * 0.84, t, 0.09, 0.12, { to: f, glide: 0.045, lp: 4000 });
      tone('sine', f * 2, t + 0.03, 0.22, 0.22);
    },

    flipMiss: function (t) {
      streak = 0;
      tone('sawtooth', 115, t, 0.2, 0.7, { to: 68, lp: 420 });
      tone('square', 58, t, 0.14, 0.3, { lp: 300 });
      noise(260, t, 0.07, 0.4, { type: 'lowpass' });
    },

    tenseStart: function (t) {
      stopTense();
      var bus = ctx.createGain();
      bus.srcs = [];
      bus.connect(master);
      tense = { bus: bus, srcs: bus.srcs, timer: setTimeout(stopTense, 3000) };
      for (var at = 0, gap = 0.44; at < 2.5; at += gap, gap = Math.max(0.085, gap * 0.86)) {
        var k = at / 2.5, dub = Math.min(0.14, gap * 0.4);
        tone('sine', 82 + 30 * k, t + at, 0.12, 0.55 + 0.4 * k, { to: 46, out: bus });
        if (gap > 0.16) tone('sine', 70 + 30 * k, t + at + dub, 0.1, 0.3 + 0.3 * k, { to: 42, out: bus });
      }
      tone('sawtooth', 110, t, 2.9, 0.16, { to: 440, glide: 2.6, a: 2.5, lp: 900, out: bus });
      noise(500, t, 2.9, 0.1, { to: 5000, a: 2.5, q: 2, out: bus });
    },

    tenseStop: stopTense,

    count: function (t) {
      for (var i = 0; i < 16; i++) {
        var at = t + i * 0.055, f = penta(C5 / 2, i);
        tone('square', f, at, 0.05, 0.13, { lp: 5000 });
        tone('triangle', f, at, 0.06, 0.4);
      }
      chime(penta(C5 / 2, 16), t + 16 * 0.055, 0.2, 0.4);
    },

    perfect: function (t) {
      var arp = [0, 4, 7, 12, 16, 19], i;
      for (i = 0; i < arp.length; i++) {
        var f = semi(C5, arp[i]), at = t + i * 0.07;
        tone('triangle', f, at, 0.22, 0.6);
        tone('square', f, at, 0.1, 0.1, { lp: 5000 });
      }
      var hit = t + arp.length * 0.07;
      [12, 16, 19, 24].forEach(function (n) {
        tone('sine', semi(C5, n), hit, 1.05, 0.3);
        tone('triangle', semi(C5, n) * 1.004, hit, 0.8, 0.14);
      });
      tone('sine', C5 / 2, hit, 0.7, 0.5);
      noise(7000, hit, 0.25, 0.12, { type: 'highpass' });
      for (i = 0; i < 14; i++) {
        tone('sine', penta(C5 * 4, (Math.random() * 8) | 0), hit + 0.05 + i * 0.065 + Math.random() * 0.03,
          0.16, 0.13 * (1 - i / 18), { a: 0.002 });
      }
    },

    close: function (t) {
      chime(semi(C5, 7), t, 0.3, 0.5);
      chime(semi(C5, 12), t + 0.09, 0.3, 0.5);
      chime(semi(C5, 16), t + 0.18, 0.45, 0.5);
    },

    ok: function (t) {
      chime(semi(C5, 4), t, 0.32, 0.45);
    },

    far: function (t) {
      tone('triangle', 311, t, 0.7, 0.6, { to: 139, a: 0.02 });
      tone('sawtooth', 155.5, t, 0.7, 0.3, { to: 69.5, a: 0.02, lp: 500 });
    },

    next: function (t) {
      noise(350, t, 0.28, 0.6, { to: 3800, a: 0.12, q: 1.5 });
      tone('sine', 260, t, 0.24, 0.18, { to: 1100, a: 0.1 });
    }
  };

  window.SFX = {
    play: function (name) {
      try {
        if (!Object.prototype.hasOwnProperty.call(sounds, name)) return;
        if (name === 'tenseStop' && !ctx) return;
        if (!ensure()) return;
        sounds[name](ctx.currentTime + 0.005);
      } catch (e) {  }
    },
    setVolume: function (v) {
      v = Number(v);
      volume = isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
      try { if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); } catch (e) {}
    },
    setMuted: function (m) {
      muted = !!m;
      try { if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); } catch (e) {}
    }
  };
})();
