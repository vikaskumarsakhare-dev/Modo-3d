/* =====================================================================
   Modo 3D  -  AUDIO   (file 8: modo-toon-audio.js)
   ---------------------------------------------------------------------
   Sound for the film: narration, music and sound effects, mixed and put into the MP4.

     kit.voice(1,{t0:0.5,volume:1})            narration = audio file number 1 chosen with the "Choose audio" button
     kit.music('warm',{volume:0.3,fadeOut:2})  background music: built-in 'warm' 'happy' 'tense' 'calm' or a chosen file (number / name)
     kit.sfx('coin',{t0:3.2})                  sound effect: built-in (no file needed) or a chosen file
     kit.audio(src,{role,t0,from,to,volume,loop,fadeIn,fadeOut,pan,rate})   everything with all options

   Built-in effects: coin ding pop whoosh paper thud click boing magic buzz cash step knock swish
   Repeat an effect:  kit.sfx('step',{t0:2,count:6,gap:0.5})
   The music gets quieter by itself while a narration is speaking (duck:0.35 = how quiet, duck:1 = never).
   The sound is saved in the MP4 (final render) and in "Quick save". Needs modo-toon-core.js.
   ===================================================================== */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var app = ctx.app;
  var A = { tracks: [], cache: null, ac: null, live: null };
  var min = Math.min, max = Math.max, abs = Math.abs, pow = Math.pow, sin = Math.sin, PI = Math.PI, floor = Math.floor;

  var reset0 = K._reset;
  K._reset = function () { if (reset0) reset0.apply(K, arguments); A.tracks = []; };

  /* ---------------- the API ---------------- */
  K.audio = function (src, o) {
    o = o || {};
    var tr = {
      src: src, role: o.role || 'sfx', t0: o.t0 || 0, from: o.from || 0, to: o.to == null ? null : o.to, vol: o.volume == null ? 1 : o.volume, loop: !!o.loop,
      fi: o.fadeIn || 0, fo: o.fadeOut || 0, pan: o.pan || 0, duck: o.duck, count: o.count || 1, gap: o.gap == null ? 0.5 : o.gap, rate: o.rate || 1
    };
    A.tracks.push(tr); return tr;
  };
  K.voice = function (src, o) { o = o || {}; o.role = 'voice'; return K.audio(src, o); };
  K.music = function (src, o) { o = o || {}; o.role = 'music'; if (o.volume == null) o.volume = 0.3; if (o.loop == null) o.loop = true; return K.audio(src, o); };
  K.sfx = function (src, o) { o = o || {}; o.role = 'sfx'; return K.audio(src, o); };

  function AC() { return window.AudioContext || window.webkitAudioContext; }
  function OAC() { return window.OfflineAudioContext || window.webkitOfflineAudioContext; }
  function chosen(src) {
    var L = window.MODO_AUDIO || [], i;
    if (typeof src === 'number') return L[src - 1] || null;
    if (typeof src === 'string') { var n = src.toLowerCase(); for (i = 0; i < L.length; i++) if (L[i].name.toLowerCase().indexOf(n) >= 0) return L[i]; }
    return null;
  }
  function sigOf() {
    var L = window.MODO_AUDIO || [];
    return JSON.stringify([A.tracks, app.duration, L.map(function (f) { return f.name + ':' + (f.size || 0); })]);
  }

  /* ---------------- built-in sounds (made from tones and noise, no files) ---------------- */
  var noiseCache = null;
  function noiseBuf(oc) {
    if (noiseCache && noiseCache.sr === oc.sampleRate) return noiseCache.b;
    var b = oc.createBuffer(1, oc.sampleRate, oc.sampleRate), d = b.getChannelData(0), i, s = 12345;
    for (i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
    noiseCache = { sr: oc.sampleRate, b: b }; return b;
  }
  function env(oc, dest, t, atk, dec, peak) {
    var g = oc.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec); g.connect(dest); return g;
  }
  function tone(oc, dest, type, f0, f1, t, atk, dec, peak) {
    var o = oc.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + atk + dec);
    o.connect(env(oc, dest, t, atk, dec, peak)); o.start(t); o.stop(t + atk + dec + 0.05);
  }
  function noise(oc, dest, t, dur, ftype, f0, f1, peak, atk) {
    var s = oc.createBufferSource(); s.buffer = noiseBuf(oc); s.loop = true;
    var fl = oc.createBiquadFilter(); fl.type = ftype; fl.frequency.setValueAtTime(f0, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    s.connect(fl); fl.connect(env(oc, dest, t, atk || 0.005, dur, peak)); s.start(t); s.stop(t + dur + (atk || 0.005) + 0.05);
  }
  var SFX = {
    coin: function (oc, d, t, v) { tone(oc, d, 'square', 1318, 0, t, 0.002, 0.07, 0.25 * v); tone(oc, d, 'square', 1976, 0, t + 0.07, 0.002, 0.25, 0.25 * v); },
    ding: function (oc, d, t, v) { tone(oc, d, 'sine', 880, 0, t, 0.003, 1.2, 0.5 * v); tone(oc, d, 'sine', 1760, 0, t, 0.003, 0.6, 0.18 * v); tone(oc, d, 'sine', 2640, 0, t, 0.003, 0.3, 0.08 * v); },
    pop: function (oc, d, t, v) { tone(oc, d, 'sine', 650, 140, t, 0.002, 0.09, 0.6 * v); },
    whoosh: function (oc, d, t, v) { noise(oc, d, t, 0.55, 'bandpass', 250, 3200, 0.7 * v, 0.18); },
    swish: function (oc, d, t, v) { noise(oc, d, t, 0.25, 'bandpass', 600, 4500, 0.5 * v, 0.06); },
    paper: function (oc, d, t, v) { var i; for (i = 0; i < 5; i++) noise(oc, d, t + i * 0.045 + (i % 2) * 0.01, 0.06, 'highpass', 2500 + i * 300, 0, 0.25 * v, 0.004); },
    thud: function (oc, d, t, v) { tone(oc, d, 'sine', 120, 40, t, 0.003, 0.28, 0.9 * v); noise(oc, d, t, 0.05, 'lowpass', 400, 0, 0.4 * v, 0.002); },
    click: function (oc, d, t, v) { noise(oc, d, t, 0.015, 'highpass', 3000, 0, 0.5 * v, 0.001); },
    boing: function (oc, d, t, v) { var o = oc.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.12); o.frequency.exponentialRampToValueAtTime(230, t + 0.45); o.connect(env(oc, d, t, 0.005, 0.45, 0.5 * v)); o.start(t); o.stop(t + 0.55); },
    magic: function (oc, d, t, v) { [1046, 1318, 1568, 2093, 2637].forEach(function (f, i) { tone(oc, d, 'sine', f, 0, t + i * 0.08, 0.004, 0.5, 0.22 * v); }); },
    buzz: function (oc, d, t, v) { var o = oc.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 118; var f = oc.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; o.connect(f); f.connect(env(oc, d, t, 0.01, 0.3, 0.35 * v)); o.start(t); o.stop(t + 0.4); },
    cash: function (oc, d, t, v) { noise(oc, d, t, 0.03, 'highpass', 2500, 0, 0.4 * v, 0.002); tone(oc, d, 'sine', 2093, 0, t + 0.06, 0.002, 0.9, 0.35 * v); tone(oc, d, 'sine', 3136, 0, t + 0.06, 0.002, 0.5, 0.15 * v); },
    step: function (oc, d, t, v) { noise(oc, d, t, 0.07, 'lowpass', 700, 200, 0.55 * v, 0.004); tone(oc, d, 'sine', 90, 50, t, 0.002, 0.07, 0.3 * v); },
    knock: function (oc, d, t, v) { SFX.thud(oc, d, t, v * 0.7); SFX.thud(oc, d, t + 0.18, v * 0.7); }
  };
  var CH = { C: [60, 64, 67], Am: [57, 60, 64], F: [53, 57, 60], G: [55, 59, 62], Dm: [50, 53, 57], E: [52, 56, 59], Cmaj7: [60, 64, 67, 71], Fmaj7: [53, 57, 60, 64], Em: [52, 55, 59] };
  var MUSIC = {
    warm: { bpm: 72, prog: ['C', 'Am', 'F', 'G'], pad: 'triangle', arp: 'sine' },
    happy: { bpm: 112, prog: ['C', 'G', 'Am', 'F'], pad: 'triangle', arp: 'square', arpVol: 0.35 },
    tense: { bpm: 88, prog: ['Am', 'F', 'Dm', 'E'], pad: 'sawtooth', arp: 'triangle', dark: true },
    calm: { bpm: 56, prog: ['Cmaj7', 'Fmaj7', 'Am', 'Em'], pad: 'sine', arp: 'sine', arpVol: 0.5 }
  };
  function mtof(m) { return 440 * pow(2, (m - 69) / 12); }
  function playMusic(oc, bus, name, t0, dur) {
    var P = MUSIC[name], beat = 60 / P.bpm, bar = beat * 4, t, i, k, ch, notes;
    for (t = t0, i = 0; t < t0 + dur; t += bar, i++) {
      ch = CH[P.prog[i % P.prog.length]];
      ch.forEach(function (m) {
        var o = oc.createOscillator(); o.type = P.pad; o.frequency.value = mtof(m);
        var f = oc.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = P.dark ? 700 : 1800;
        var g = oc.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + bar * 0.25); g.gain.linearRampToValueAtTime(0.07, t + bar * 0.8); g.gain.linearRampToValueAtTime(0.0001, t + bar + 0.15);
        o.connect(f); f.connect(g); g.connect(bus); o.start(t); o.stop(t + bar + 0.2);
      });
      var b = oc.createOscillator(); b.type = 'sine'; b.frequency.value = mtof(ch[0] - 24);
      var bg = oc.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.linearRampToValueAtTime(0.22, t + 0.03); bg.gain.exponentialRampToValueAtTime(0.0001, t + bar * 0.95);
      b.connect(bg); bg.connect(bus); b.start(t); b.stop(t + bar);
      for (k = 0; k < 8; k++) {
        var nt = t + k * beat / 2, m2 = ch[k % ch.length] + 12 * (1 + (k % 3 === 2 ? 1 : 0)), o2 = oc.createOscillator(); o2.type = P.arp; o2.frequency.value = mtof(m2);
        var g2 = oc.createGain(), pk = 0.09 * (P.arpVol == null ? 1 : P.arpVol); g2.gain.setValueAtTime(0.0001, nt); g2.gain.linearRampToValueAtTime(pk, nt + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, nt + beat * 0.9);
        o2.connect(g2); g2.connect(bus); o2.start(nt); o2.stop(nt + beat);
      }
    }
  }

  /* ---------------- decoding + mixing ---------------- */
  function decodeFile(f) {
    if (f._buf) return Promise.resolve(f._buf);
    if (!A.ac) A.ac = new (AC())();
    return fetch(f.url).then(function (r) { return r.arrayBuffer(); }).then(function (ab) {
      return new Promise(function (res, rej) { var p = A.ac.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
    }).then(function (b) { f._buf = b; return b; });
  }
  function duckAt(t, voices, amt) {
    var m = 1, i, a, b, v;
    for (i = 0; i < voices.length; i++) {
      a = voices[i][0]; b = voices[i][1];
      if (t < a - 0.3 || t > b + 0.7) continue;
      if (t < a) v = 1 + (amt - 1) * (t - (a - 0.3)) / 0.3; else if (t <= b) v = amt; else v = amt + (1 - amt) * (t - b) / 0.7;
      if (v < m) m = v;
    }
    return m;
  }
  function curve(t0, len, vol, fi, fo, voices, amt) {
    var n = max(2, floor(len * 50)), c = new Float32Array(n), i, t, e;
    for (i = 0; i < n; i++) {
      t = len * i / (n - 1); e = vol;
      if (fi > 0) e *= min(1, t / fi); if (fo > 0) e *= min(1, (len - t) / fo);
      if (voices) e *= duckAt(t0 + t, voices, amt);
      c[i] = max(0, e);
    }
    return c;
  }
  async function mix(duration) {
    var sr = duration > 300 ? 32000 : 44100, oc = new (OAC())(2, max(1, Math.ceil(duration * sr)), sr), master = oc.createGain(), comp = oc.createDynamicsCompressor();
    comp.threshold.value = -8; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2; master.connect(comp); comp.connect(oc.destination);
    var prep = [], voices = [], i, p, tr, f, buf;
    for (i = 0; i < A.tracks.length; i++) {
      tr = A.tracks[i]; p = { tr: tr, buf: null, kind: null };
      if (typeof tr.src === 'string' && SFX[tr.src]) p.kind = 'sfx';
      else if (typeof tr.src === 'string' && MUSIC[tr.src]) p.kind = 'music';
      else { f = chosen(tr.src); if (f) { try { p.buf = await decodeFile(f); } catch (e) { try { console.log('Modo audio: cannot read ' + f.name); } catch (e2) { } } } }
      if (tr.role === 'voice' && p.buf) voices.push([tr.t0, tr.t0 + ((tr.to != null ? tr.to : p.buf.duration) - tr.from) / tr.rate]);
      prep.push(p);
    }
    prep.forEach(function (p) {
      var tr = p.tr, k, amt = tr.duck == null ? 0.35 : tr.duck, bus, len;
      if (p.kind === 'sfx') { for (k = 0; k < tr.count; k++) if (tr.t0 + k * tr.gap < duration) SFX[tr.src](oc, master, tr.t0 + k * tr.gap, tr.vol); return; }
      if (p.kind === 'music') {
        len = max(0.1, duration - tr.t0); bus = oc.createGain(); bus.connect(master);
        bus.gain.setValueCurveAtTime(curve(tr.t0, len, tr.vol, tr.fi, tr.fo, tr.role === 'music' ? voices : null, amt), tr.t0, len);
        playMusic(oc, bus, tr.src, tr.t0, len); return;
      }
      if (!p.buf) return;
      var s = oc.createBufferSource(), g = oc.createGain(), pan = oc.createStereoPanner ? oc.createStereoPanner() : null, endT = tr.to != null ? tr.to : p.buf.duration;
      s.buffer = p.buf; s.playbackRate.value = tr.rate;
      if (tr.loop) { s.loop = true; s.loopStart = tr.from; s.loopEnd = endT; len = max(0.1, duration - tr.t0); }
      else len = max(0.05, (endT - tr.from) / tr.rate);
      len = min(len, max(0.05, duration - tr.t0));
      s.connect(g); if (pan) { pan.pan.value = max(-1, min(1, tr.pan)); g.connect(pan); pan.connect(master); } else g.connect(master);
      g.gain.setValueCurveAtTime(curve(tr.t0, len, tr.vol, tr.fi, tr.fo, tr.role === 'music' ? voices : null, amt), tr.t0, len);
      if (tr.loop) { s.start(tr.t0, tr.from); s.stop(tr.t0 + len); } else s.start(tr.t0, tr.from, (endT - tr.from));
    });
    return oc.startRendering();
  }
  async function mixCached(duration) {
    var sg = sigOf();
    if (A.cache && A.cache.sig === sg) return A.cache.buffer;
    var b = await mix(duration); A.cache = { sig: sg, buffer: b, aac: null }; return b;
  }

  /* ---------------- AAC for the MP4 ---------------- */
  var SRI = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
  async function encodeAAC(buffer) {
    if (!window.AudioEncoder || !window.AudioData) return null;
    var sr = buffer.sampleRate, cfg = { codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: 2, bitrate: 128000 };
    var sup = await AudioEncoder.isConfigSupported(cfg); if (!sup || !sup.supported) return null;
    var parts = [], sizes = [], asc = null, err = null;
    var enc = new AudioEncoder({
      output: function (chunk, meta) {
        var d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); parts.push(d); sizes.push(d.length);
        if (!asc && meta && meta.decoderConfig && meta.decoderConfig.description) { var ds = meta.decoderConfig.description; asc = new Uint8Array(ds.buffer ? ds.buffer.slice(ds.byteOffset, ds.byteOffset + ds.byteLength) : ds); }
      },
      error: function (e) { err = e; }
    });
    enc.configure(cfg);
    var L = buffer.getChannelData(0), R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L, N = buffer.length, STEP = 4096, i, n, data;
    for (i = 0; i < N && !err; i += STEP) {
      n = min(STEP, N - i); data = new Float32Array(n * 2); data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
      var ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / sr * 1e6), data: data });
      enc.encode(ad); ad.close();
      while (enc.encodeQueueSize > 8) await new Promise(function (r) { setTimeout(r, 0); });
    }
    await enc.flush(); try { enc.close(); } catch (e) { }
    if (err || !sizes.length) return null;
    if (!asc) { var fi = SRI.indexOf(sr); if (fi < 0) fi = 4; asc = new Uint8Array([(2 << 3) | (fi >> 1), ((fi & 1) << 7) | (2 << 3)]); }
    return { blob: new Blob(parts), sizes: sizes, sr: sr, ch: 2, asc: asc, frames: sizes.length };
  }

  /* ---------------- hooks used by index.html ---------------- */
  app._hasAudio = function () { return A.tracks.length > 0; };
  app._audioCached = function () { return !!(A.cache && A.cache.sig === sigOf()); };
  app._audioPrep = function () { return mixCached(app.duration).then(function () { return true; }, function (e) { try { console.log('Modo audio mix failed', e); } catch (e2) { } A.cache = { sig: sigOf(), buffer: null }; return false; }); };
  /* final render: AAC data for the MP4 (null = no sound) */
  app._buildAudio = async function (seconds) {
    if (!A.tracks.length || !OAC()) return null;
    var buf = await mixCached(seconds), pk = A.cache && A.cache.aac;
    if (!buf) return null;
    if (pk && pk.seconds === seconds) return pk;
    pk = await encodeAAC(buf); if (pk) { pk.seconds = seconds; A.cache.aac = pk; }
    return pk;
  };
  /* quick save (live recording): a ready audio track + start/stop */
  app._audioTrack = function () {
    if (!A.cache || !A.cache.buffer || !AC()) return null;
    try {
      var ac = new (AC())(), dest = ac.createMediaStreamDestination();
      A.live = { ac: ac, dest: dest, src: null };
      return dest.stream.getAudioTracks()[0] || null;
    } catch (e) { A.live = null; return null; }
  };
  app._audioPlay = function () {
    var L = A.live; if (!L || !A.cache || !A.cache.buffer) return;
    try { if (L.ac.state === 'suspended') L.ac.resume(); var s = L.ac.createBufferSource(); s.buffer = A.cache.buffer; s.connect(L.dest); s.start(); L.src = s; } catch (e) { }
  };
  app._audioStop = function () {
    var L = A.live; if (!L) return;
    try { if (L.src) L.src.stop(); } catch (e) { } try { L.ac.close(); } catch (e) { } A.live = null;
  };
  /* "Play sound" button: listen to the mix */
  app._audioTest = async function () {
    if (!A.tracks.length) return false;
    var b = await mixCached(app.duration); if (!b || !AC()) return false;
    var ac = new (AC())(), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(); s.onended = function () { try { ac.close(); } catch (e) { } };
    return true;
  };
});
