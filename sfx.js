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

  var demo = null;
  var DEMO_BASS = [110, 110, 130.81, 130.81, 87.31, 87.31, 98, 98];
  var DEMO_LEAD = [0, 2, 4, 2, 3, 1, 2, 0];
  function demoStep() {
    if (!demo) return;
    var t = ctx.currentTime + 0.03, i = demo.i++ % 8, bus = demo.bus;
    if (i % 2 === 0) tone('sine', 150, t, 0.16, 0.9, { to: 50, out: bus });
    else noise(7000, t, 0.04, 0.25, { type: 'highpass', out: bus });
    tone('sawtooth', DEMO_BASS[i], t, 0.2, 0.35, { lp: 500, out: bus });
    tone('triangle', penta(C5 / 2, DEMO_LEAD[i]), t, 0.22, 0.4, { out: bus });
  }
  function stopDemo() {
    var d = demo;
    if (!d) return;
    demo = null;
    clearInterval(d.step);
    clearTimeout(d.stop);
    d.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    setTimeout(function () { try { d.bus.disconnect(); } catch (e) {} }, 400);
  }

  function tapWave(sr, k, hard) {
    var len = Math.floor(sr * 0.06), d = new Float32Array(len), TAU = 2 * Math.PI, parts = [], i, j;
    function part(f, tau, amp) {
      parts.push([TAU * f / sr, Math.exp(-1 / (tau * sr)), amp * (Math.random() < 0.5 ? -1 : 1)]);
    }
    part((70 + Math.random() * 45) * k, 0.011, 0.34);
    for (j = 0; j < 2; j++) part((120 + Math.random() * 180) * k, 0.006, 0.34);
    for (j = 0; j < 3; j++) part((300 + Math.random() * 500) * k, 0.004, 0.2 * hard);
    for (j = 0; j < 3; j++) part(800 + Math.random() * 1700, 0.0018, 0.11 * hard);
    for (j = 0; j < 3; j++) part((110 + Math.random() * 200) * k, 0.014, 0.19);
    for (j = 0; j < 3; j++) part(320 + Math.random() * 600, 0.01, 0.08 * hard);
    for (j = 0; j < 2; j++) part(900 + Math.random() * 1000, 0.008, 0.04 * hard);
    for (i = 0; i < len; i++) {
      var t = i / sr, w1 = TAU * 58 * k * t, w2 = TAU * 144 * k * t, w3 = TAU * 400 * t;
      var y = Math.exp(-t / 0.0095) * (0.633 * Math.cos(w1) - 0.251 * Math.sin(w1)) +
        Math.exp(-t / 0.00662) * (0.375 * Math.cos(w2) + 0.056 * Math.sin(w2)) -
        Math.exp(-t / 0.0003) * (Math.cos(w3) + 1.264 * Math.sin(w3));
      for (j = 0; j < parts.length; j++) {
        y += parts[j][2] * Math.sin(parts[j][0] * i);
        parts[j][2] *= parts[j][1];
      }
      d[i] = y * Math.min(1, (len - i) / (sr * 0.005));
    }
    return d;
  }

  function fingerTap(t, lvl, pan) {
    var k = Math.pow(2, (Math.random() * 2 - 1) * 1.5 / 12);
    var wave = tapWave(ctx.sampleRate, k, 0.7 + Math.random() * 0.6);
    var buf = ctx.createBuffer(1, wave.length, ctx.sampleRate);
    var peak = 0, i;
    for (i = 0; i < wave.length; i++) peak = Math.max(peak, Math.abs(wave[i]));
    for (i = 0; i < wave.length; i++) wave[i] /= peak;
    buf.getChannelData(0).set(wave);
    var src = ctx.createBufferSource(), g = ctx.createGain(), out = g;
    src.buffer = buf;
    g.gain.value = 1.4 * lvl;
    src.connect(g);
    if (ctx.createStereoPanner) {
      out = ctx.createStereoPanner();
      out.pan.value = pan;
      g.connect(out);
    }
    out.connect(master);
    src.onended = function () { try { src.disconnect(); g.disconnect(); out.disconnect(); } catch (e) {} };
    src.start(t);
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
      tone('sine', 620, t, 0.1, 0.3, { to: 780, glide: 0.05, a: 0.01 });
      tone('triangle', 1240, t, 0.05, 0.04, { a: 0.008 });
    },

    hover: function (t) {
      var ms = nowMs();
      if (ms - lastTick < 60) return;
      lastTick = ms;
      var side = Math.random() < 0.5 ? -1 : 1;
      fingerTap(t, 0.7 + Math.random() * 0.3, side * (0.15 + Math.random() * 0.45));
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
        if ((name === 'tick' || name === 'hover') && ctx.state !== 'running') return;
        sounds[name](ctx.currentTime + 0.005);
      } catch (e) {  }
    },
    demo: function (v) {
      try {
        v = Math.min(1, Math.max(0, Number(v) || 0));
        if (!v || !ensure()) return stopDemo();
        if (!demo) {
          var bus = ctx.createGain();
          bus.gain.value = 0;
          bus.connect(ctx.destination);
          demo = { bus: bus, i: 0, step: setInterval(demoStep, 250) };
          demoStep();
        }
        demo.bus.gain.setTargetAtTime(0.5 * v, ctx.currentTime, 0.03);
        clearTimeout(demo.stop);
        demo.stop = setTimeout(stopDemo, 1500);
      } catch (e) {}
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
