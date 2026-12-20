/* =====================================================================
   Modo 3D  -  TOON WORLD   (file 3 of 4: modo-toon-world.js)
   ---------------------------------------------------------------------
   Info props   : K.sign  K.paper (newspaper/certificate/check/note)  K.paperStack
   Particles    : K.leaves  K.leafCarpet  K.coins
   Autumn set   : K.autumnTree  K.facade  K.porch  K.church  K.street  K.retroCar
                  K.prop('broom'|'desk'|'chair'|'bookshelf'|'globe'|'jar'|'bench'|
                         'mailbox'|'gaspump'|'lamp'|'flagpole'|'meter'|'hydrant'|'crate'|'barrel')
   Rooms        : K.room({kind:'office'|'library'|'shop'}) K.rug K.frame K.shelfGoods
   Captions     : K.toonCaptions  (bold word-by-word captions, thick ink outline, pop-in)
   Needs modo-toon-core.js (loaded before this file).
   ===================================================================== */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var THREE = ctx.THREE, app = ctx.app, scene = ctx.scene, camera = ctx.camera;
  var TN = K._toon;
  if (!TN) return;

  var sin = Math.sin, cos = Math.cos, abs = Math.abs, PI = Math.PI, max = Math.max, min = Math.min, floor = Math.floor;
  function M(c, o) { return K.toonMat(c, o); }
  function rand() { return app.rand(); }
  function mesh(g, m, x, y, z, p) { var o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); if (p) p.add(o); return o; }
  function box(w, h, d, m, x, y, z, p) { return mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p); }
  function cyl(a, b, h, m, x, y, z, p, s) { return mesh(new THREE.CylinderGeometry(a, b, h, s || 12), m, x, y, z, p); }
  function sph(r, m, x, y, z, p, sx, sy, sz) { var o = mesh(new THREE.SphereGeometry(1, 14, 10), m, x, y, z, p); o.scale.set(r * (sx || 1), r * (sy || 1), r * (sz || 1)); return o; }
  function hex(c) { return '#' + ('000000' + new THREE.Color(c).getHex().toString(16)).slice(-6); }
  var FONT = '"Montserrat","Arial Black","Noto Sans Devanagari","Mukta","Arial",sans-serif';
  var SERIF = '"Georgia","Times New Roman","Noto Serif",serif';

  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); draw(g, w, h);
    var t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  function fitText(g, s, font, px, maxw) {
    g.font = font.replace('{px}', Math.round(px)); var w = g.measureText(s).width;
    if (w > maxw) px = px * maxw / w;
    g.font = font.replace('{px}', Math.round(px)); return px;
  }
  function wrap(g, text, maxw) {
    var words = String(text).split(/\s+/), lines = [], cur = '', i, t;
    for (i = 0; i < words.length; i++) { t = cur ? cur + ' ' + words[i] : words[i]; if (g.measureText(t).width > maxw && cur) { lines.push(cur); cur = words[i]; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  }
  function lit(tex) { return M(0xffffff, { map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.42 }); }
  function slab(w, h, d, frontMat, edgeMat) {
    return mesh(new THREE.BoxGeometry(w, h, d), [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, edgeMat]);
  }

  /* =====================================================================
     SIGNS  K.sign({text|lines:[..], w,h, bg, fg, border, frame, post, sizes:[..]})
     ===================================================================== */
  K.sign = function (o) {
    o = o || {};
    var w = o.w || 2, h = o.h || 1, d = o.depth || 0.07, lines = o.lines || [o.text || 'SIGN'];
    var bg = o.bg != null ? hex(o.bg) : '#fff6d8', fg = o.fg != null ? hex(o.fg) : '#2b2118', bd = o.border != null ? hex(o.border) : null;
    var cw = min(1024, floor(w * 420)), ch = floor(cw * h / w);
    var tex = canvasTex(cw, ch, function (g) {
      g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
      if (bd) { g.strokeStyle = bd; g.lineWidth = ch * 0.045; g.strokeRect(ch * 0.05, ch * 0.05, cw - ch * 0.1, ch - ch * 0.1); }
      var n = lines.length, i, y, px;
      for (i = 0; i < n; i++) {
        y = ch * (i + 0.5) / n;
        px = (o.sizes && o.sizes[i] ? o.sizes[i] : (n === 1 ? 0.5 : 0.7 / n * (i === 0 ? 1.15 : 0.9))) * ch;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = (o.colors && o.colors[i]) ? hex(o.colors[i]) : fg;
        fitText(g, lines[i], 'bold {px}px ' + FONT, px, cw * 0.88); g.fillText(lines[i], cw / 2, y);
      }
    });
    var grp = new THREE.Group();
    var board = slab(w, h, d, lit(tex), M(o.frame != null ? o.frame : 0x3a2a1c)); grp.add(board);
    if (o.post) { var pl = o.postLen || 2; cyl(0.045, 0.05, pl, M(0x3a3a3a), 0, -h / 2 - pl / 2 + 0.05, -d, grp, 8); }
    grp.userData.board = board; K.outline(grp);
    return grp;
  };

  /* =====================================================================
     PAPER  K.paper({kind:'newspaper'|'certificate'|'check'|'note', w,h, title, year, headline, sub, amount, company})
     ===================================================================== */
  K.paper = function (o) {
    o = o || {}; var kind = o.kind || 'note', w = o.w || (kind === 'newspaper' ? 0.5 : kind === 'check' ? 0.52 : 0.36), h = o.h || (kind === 'newspaper' ? 0.66 : kind === 'check' ? 0.24 : 0.46);
    var cw = 512, ch = floor(512 * h / w);
    var tex = canvasTex(cw, ch, function (g) {
      var i;
      if (kind === 'newspaper') {
        g.fillStyle = '#f1ead6'; g.fillRect(0, 0, cw, ch);
        g.fillStyle = '#1a1612'; g.textAlign = 'center'; g.textBaseline = 'middle';
        fitText(g, (o.title || 'THE DAILY').toUpperCase(), 'bold {px}px ' + SERIF, ch * 0.1, cw * 0.86); g.fillText((o.title || 'THE DAILY').toUpperCase(), cw / 2, ch * 0.08);
        g.fillRect(cw * 0.05, ch * 0.14, cw * 0.9, 3);
        if (o.year != null) { fitText(g, String(o.year), 'bold {px}px ' + SERIF, ch * 0.2, cw * 0.7); g.fillText(String(o.year), cw / 2, ch * 0.28); }
        var hl = o.headline || ''; if (hl) { g.font = 'bold ' + Math.round(ch * 0.095) + 'px ' + SERIF; wrap(g, hl, cw * 0.86).slice(0, 3).forEach(function (ln, q) { g.fillText(ln, cw / 2, ch * (o.year != null ? 0.46 : 0.3) + q * ch * 0.105); }); }
        g.fillStyle = '#8f8a7c'; g.fillRect(cw * 0.07, ch * 0.7, cw * 0.28, ch * 0.2);
        g.fillStyle = '#2a2620'; for (i = 0; i < 6; i++) g.fillRect(cw * 0.4, ch * (0.7 + i * 0.035), cw * (0.5 - (i % 3) * 0.05), ch * 0.012);
        if (o.sub) { g.font = '600 ' + Math.round(ch * 0.04) + 'px ' + SERIF; g.textAlign = 'left'; g.fillText(o.sub, cw * 0.07, ch * 0.94); }
      } else if (kind === 'certificate') {
        g.fillStyle = '#eef0c8'; g.fillRect(0, 0, cw, ch);
        g.strokeStyle = '#b8902b'; g.lineWidth = ch * 0.05; g.strokeRect(ch * 0.05, ch * 0.05, cw - ch * 0.1, ch - ch * 0.1);
        g.strokeStyle = '#4d6b3a'; g.lineWidth = 4; g.strokeRect(ch * 0.11, ch * 0.11, cw - ch * 0.22, ch - ch * 0.22);
        g.fillStyle = '#2b2118'; g.textAlign = 'center'; g.textBaseline = 'middle';
        fitText(g, (o.company || 'MAPLE RAIL CO.'), 'bold {px}px ' + SERIF, ch * 0.09, cw * 0.7); g.fillText(o.company || 'MAPLE RAIL CO.', cw / 2, ch * 0.28);
        fitText(g, (o.title || '1 SHARE'), 'bold {px}px ' + FONT, ch * 0.13, cw * 0.7); g.fillText(o.title || '1 SHARE', cw / 2, ch * 0.5);
        g.fillStyle = '#b8902b'; g.beginPath(); g.arc(cw / 2, ch * 0.74, ch * 0.09, 0, PI * 2); g.fill();
        if (o.sub) { g.fillStyle = '#2b2118'; fitText(g, o.sub, 'bold {px}px ' + FONT, ch * 0.05, cw * 0.6); g.fillText(o.sub, cw / 2, ch * 0.9); }
      } else if (kind === 'check') {
        g.fillStyle = '#e4f0e0'; g.fillRect(0, 0, cw, ch);
        g.strokeStyle = '#4d6b3a'; g.lineWidth = 5; g.strokeRect(8, 8, cw - 16, ch - 16);
        g.fillStyle = '#1d2a1a'; g.textBaseline = 'middle'; g.textAlign = 'left';
        g.font = 'bold ' + Math.round(ch * 0.12) + 'px ' + FONT; g.fillText(o.title || 'PAY TO THE ORDER OF', cw * 0.06, ch * 0.2);
        g.textAlign = 'center'; fitText(g, o.amount || '$5,000,000', 'bold {px}px ' + FONT, ch * 0.34, cw * 0.84); g.fillStyle = '#1f5e2e'; g.fillText(o.amount || '$5,000,000', cw / 2, ch * 0.58);
        g.fillStyle = '#1d2a1a'; g.fillRect(cw * 0.55, ch * 0.88, cw * 0.38, 3);
      } else {
        g.fillStyle = o.bg != null ? hex(o.bg) : '#fffdf2'; g.fillRect(0, 0, cw, ch);
        g.fillStyle = '#2b2118'; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (o.title) { fitText(g, o.title, 'bold {px}px ' + FONT, ch * 0.12, cw * 0.86); g.fillText(o.title, cw / 2, ch * 0.14); }
        if (o.headline) { g.font = 'bold ' + Math.round(ch * 0.08) + 'px ' + FONT; wrap(g, o.headline, cw * 0.86).slice(0, 5).forEach(function (ln, q) { g.fillText(ln, cw / 2, ch * 0.34 + q * ch * 0.1); }); }
        for (i = 0; i < 4; i++) { g.fillStyle = '#c9c3b2'; g.fillRect(cw * 0.1, ch * (0.62 + i * 0.07), cw * (0.8 - (i % 2) * 0.2), ch * 0.02); }
      }
    });
    var p = slab(w, h, 0.012, lit(tex), M(0xf4efe0)); K.outline(p);
    var g = new THREE.Group(); g.add(p); g.userData.size = [w, h]; return g;
  };

  /* growing pile of papers: K.paperStack({w,h,sheet}) + K.paperStackAt(st,t,{t0,t1,from,to}) */
  K.paperStack = function (o) {
    o = o || {}; var w = o.w || 0.4, d = o.h || 0.3, sheet = o.sheet || 0.006, tints = o.tints || ['#ffffff', '#e8eef4', '#dce8f0', '#f4f0e4'];
    var tex = canvasTex(8, 32, function (g) { for (var i = 0; i < 8; i++) { g.fillStyle = tints[i % tints.length]; g.fillRect(0, i * 4, 8, 3); g.fillStyle = '#8a93a0'; g.fillRect(0, i * 4 + 3, 8, 1); } });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.NearestFilter;
    var side = M(0xffffff, { map: tex }), top = M(0xf6f2e6);
    var g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
    var m = mesh(g, [side, side, top, top, side, side]);
    var grp = new THREE.Group(); grp.add(m);
    grp.userData.st = { m: m, w: w, d: d, sheet: sheet, tex: tex, h: 0 };
    K.paperStackAt(grp, 0, { from: o.from == null ? 0.05 : o.from, to: o.from == null ? 0.05 : o.from, t0: 0, t1: 1 });
    K.outline(grp); return grp;
  };
  K.paperStackAt = function (grp, t, o) {
    o = o || {}; var st = grp.userData.st, k = K.smooth(o.t0 || 0, o.t1 == null ? 1 : o.t1, t);
    var h = max(0.001, (o.from == null ? 0.05 : o.from) + ((o.to == null ? 1 : o.to) - (o.from == null ? 0.05 : o.from)) * k);
    st.m.scale.set(st.w, h, st.d); st.tex.repeat.set(1, h / (st.sheet * 8)); st.h = h;
  };

  /* =====================================================================
     PARTICLES
     ===================================================================== */
  /* falling autumn leaves around the camera */
  K.leaves = function (o) {
    o = o || {};
    var n = o.count || 120, A = o.area || [26, 12, 26], cols = o.colors || [0xd2561c, 0xe39a2b, 0xb3361a, 0xc9a227], sz = o.size || 0.11, wind = o.wind || [0.6, 0.2];
    var geo = new THREE.CircleGeometry(1, 5), groups = [], per = Math.ceil(n / cols.length), i, j, data = [];
    cols.forEach(function (c) {
      var im = new THREE.InstancedMesh(geo, M(c, { side: THREE.DoubleSide }), per); im.frustumCulled = false; im.userData.noOutline = true; scene.add(im); groups.push(im);
    });
    for (i = 0; i < cols.length * per; i++) data.push({ x: rand(), y: rand(), z: rand(), v: 0.5 + rand() * 0.7, ph: rand() * 6.28, sp: 1 + rand() * 2, s: 0.6 + rand() * 0.8 });
    var dm = new THREE.Object3D(), at = o.at || [0, 0, 0], follow = o.follow !== false;
    app.onUpdate(function (t) {
      var cx = follow ? camera.position.x : at[0], cz = follow ? camera.position.z : at[2], q = 0;
      groups.forEach(function (im, gi) {
        for (j = 0; j < per; j++) {
          var d = data[gi * per + j], y = (((d.y * A[1] - t * d.v) % A[1]) + A[1]) % A[1];
          var x = cx + (((d.x * A[0] + t * wind[0] * 0.5 + sin(t * d.sp + d.ph) * 0.6) % A[0]) + A[0]) % A[0] - A[0] / 2;
          var z = cz + (((d.z * A[2] + t * wind[1] * 0.5) % A[2]) + A[2]) % A[2] - A[2] / 2;
          dm.position.set(x, at[1] + y, z); dm.rotation.set(t * d.sp + d.ph, t * d.sp * 0.7, d.ph); dm.scale.setScalar(sz * d.s); dm.updateMatrix(); im.setMatrixAt(j, dm.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
      });
    });
    return groups;
  };
  /* leaves lying on the ground */
  K.leafCarpet = function (o) {
    o = o || {};
    var n = o.count || 600, A = o.area || [10, 6], cols = o.colors || [0xd2561c, 0xe39a2b, 0xb3361a, 0xc9a227], sz = o.size || 0.1, y = o.y == null ? 0.012 : o.y;
    var geo = new THREE.CircleGeometry(1, 5), per = Math.ceil(n / cols.length), g = new THREE.Group(), dm = new THREE.Object3D(), j;
    cols.forEach(function (c) {
      var im = new THREE.InstancedMesh(geo, M(c, { side: THREE.DoubleSide }), per); im.userData.noOutline = true;
      for (j = 0; j < per; j++) {
        var cl = rand() < 0.5 ? 0.45 : 1;
        dm.position.set((rand() - 0.5) * A[0] * cl, y + rand() * 0.01, (rand() - 0.5) * A[1] * cl);
        dm.rotation.set(-PI / 2 + (rand() - 0.5) * 0.3, 0, rand() * 6.28); dm.scale.setScalar(sz * (0.6 + rand() * 0.9)); dm.updateMatrix(); im.setMatrixAt(j, dm.matrix);
      }
      im.instanceMatrix.needsUpdate = true; g.add(im);
    });
    return g;
  };
  /* gold coins popping out: K.coins({at:[x,y,z], t0, t1, count, size}) */
  K.coins = function (o) {
    o = o || {};
    var n = o.count || 20, t0 = o.t0 || 0, t1 = o.t1 != null ? o.t1 : t0 + 3, sz = o.size || 0.07, life = o.life || 1.2, at = o.at || [0, 0, 0];
    var g = new THREE.Group(); g.position.set(at[0], at[1], at[2]);
    var geo = new THREE.CylinderGeometry(1, 1, 0.18, 18); geo.rotateX(PI / 2);
    var gold = M(0xf4b92a), coins = [], i;
    for (i = 0; i < n; i++) {
      var c = mesh(geo, gold); c.scale.setScalar(sz); c.visible = false; g.add(c); K.outline(c);
      coins.push({ m: c, ts: t0 + (i / n) * (t1 - t0), vx: (rand() - 0.5) * 0.8, vy: 1.8 + rand() * 1.2, vz: (rand() - 0.5) * 0.8, sp: 5 + rand() * 6, ph: rand() * 6 });
    }
    app.onUpdate(function (t) {
      coins.forEach(function (c) {
        var u = t - c.ts, vis = u >= 0 && u <= life; c.m.visible = vis; if (!vis) return;
        c.m.position.set(c.vx * u, c.vy * u - 4.9 * u * u, c.vz * u); c.m.rotation.set(0.5, u * c.sp + c.ph, 0);
        c.m.scale.setScalar(sz * min(1, u * 8) * min(1, (life - u) * 6));
      });
    });
    return g;
  };

  /* =====================================================================
     AUTUMN SET
     ===================================================================== */
  K.autumnTree = function (o) {
    o = o || {};
    var h = o.h || 5, pal = o.leaf || [0xd2561c, 0xe39a2b, 0xb3361a], g = new THREE.Group(), crown = new THREE.Group();
    var trunk = cyl(0.18 * h / 5, 0.28 * h / 5, h * 0.55, M(o.trunk != null ? o.trunk : 0x5b3d26), 0, h * 0.275, 0, g, 8);
    var n = o.blobs || 5, i;
    crown.position.set(0, h * 0.5, 0); g.add(crown);
    for (i = 0; i < n; i++) {
      var an = i / n * PI * 2, r = h * (0.2 + rand() * 0.06), c = pal[i % pal.length];
      var b = mesh(new THREE.IcosahedronGeometry(1, 1), M(c), sin(an) * h * 0.2, h * (0.15 + rand() * 0.18), cos(an) * h * 0.2, crown); b.scale.setScalar(r);
    }
    mesh(new THREE.IcosahedronGeometry(1, 1), M(pal[0]), 0, h * 0.38, 0, crown).scale.setScalar(h * 0.26);
    g.userData.crown = crown; g.userData.ph = rand() * 6;   /* K.sway(tree,t,1) works */
    K.outline(g); return g;
  };

  function tex2(w, h, fn) { var t = canvasTex(w, h, fn); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  function sidingTex(style, col) {
    var c = hex(col);
    return tex2(128, 128, function (g) {
      g.fillStyle = c; g.fillRect(0, 0, 128, 128);
      if (style === 'brick') {
        g.fillStyle = 'rgba(40,20,15,.55)'; var r, x;
        for (r = 0; r < 8; r++) { g.fillRect(0, r * 16, 128, 2); for (x = (r % 2) * 16; x < 128; x += 32) g.fillRect(x, r * 16, 2, 16); }
      } else if (style === 'stone') {
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, 128, 3); g.fillRect(0, 64, 128, 3); g.fillRect(40, 0, 3, 64); g.fillRect(96, 64, 3, 64);
      } else {
        for (var q = 0; q < 8; q++) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, q * 16 + 13, 128, 3); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, q * 16, 128, 2); }
      }
    });
  }
  function windowAt(g, x, y, z, w, h, frame, glass) {
    box(w + 0.16, h + 0.16, 0.08, M(frame), x, y, z, g);
    box(w, h, 0.1, M(glass, { emissive: 0x1d3050, emissiveIntensity: 0.6 }), x, y, z + 0.01, g).userData.noOutline = true;
    box(0.05, h, 0.12, M(frame), x, y, z + 0.02, g); box(w, 0.05, 0.12, M(frame), x, y, z + 0.02, g);
  }
  /* K.facade({style:'clapboard'|'brick'|'stone', w,h,d,floors, color, roof:'gable'|'flat'|'none', roofColor,
              windows, door, awning, sign:{text,...}, porch}) -> Group facing +z, floor at y=0 */
  K.facade = function (o) {
    o = o || {};
    var style = o.style || 'clapboard', w = o.w || 8, floors = o.floors || 1, h = o.h || 3.4 * floors, d = o.d || 5;
    var col = o.color != null ? o.color : (style === 'brick' ? 0xa5472f : style === 'stone' ? 0x9a9488 : 0xf1e3a8);
    var g = new THREE.Group(), tx = sidingTex(style, col);
    tx.repeat.set(w / 2.4, h / 2.4);
    var wallF = M(0xffffff, { map: tx }), wallS = M(col);
    mesh(new THREE.BoxGeometry(w, h, d), [wallS, wallS, wallS, wallS, wallF, wallS], 0, h / 2, 0, g);
    var frame = o.trim != null ? o.trim : 0xf6f1e4, glass = 0x6f8fb0, z = d / 2 + 0.02;
    var cols = o.windows != null ? o.windows : max(1, Math.round(w / 2.8)), f, c;
    for (f = 0; f < floors; f++) {
      for (c = 0; c < cols; c++) {
        var wx = (c - (cols - 1) / 2) * (w / cols), isDoor = o.door !== false && f === 0 && c === floor(cols / 2) && cols % 2 === 1;
        if (isDoor) continue;
        if (f === 0 && o.shopWindow) { windowAt(g, wx, 1.45, z, w / cols * 0.78, 1.7, frame, glass); }
        else windowAt(g, wx, f * 3.4 + 1.9, z, 1.0, 1.4, frame, glass);
      }
    }
    if (o.door !== false) {
      var dx = cols % 2 === 1 ? 0 : -w * 0.25;
      box(1.1, 2.2, 0.1, M(o.doorColor != null ? o.doorColor : 0x2f5a3f), dx, 1.1, z, g); box(0.7, 0.8, 0.12, M(0xc9d6e0, { emissive: 0x20324a, emissiveIntensity: 0.5 }), dx, 1.5, z + 0.01, g).userData.noOutline = true;
      sph(0.05, M(0xc9a227), dx + 0.38, 1.05, z + 0.08, g);
      box(1.5, 0.14, 0.6, M(0x8a8478), dx, 0.07, z + 0.3, g);
    }
    if (o.awning != null) {
      var aw = tex2(128, 32, function (gg) { for (var i = 0; i < 8; i++) { gg.fillStyle = i % 2 ? '#f5f0e6' : hex(o.awning === true ? 0x2f5a3f : o.awning); gg.fillRect(i * 16, 0, 16, 32); } });
      var am = M(0xffffff, { map: aw }), a = box(w * 0.9, 0.08, 1.1, am, 0, 2.6, d / 2 + 0.55, g); a.rotation.x = 0.28;
    }
    if (o.sign) {
      var so = o.sign; so.w = so.w || w * 0.55; so.h = so.h || 0.8;
      var sg = K.sign(so); sg.position.set(0, h * (floors > 1 ? 0.9 : 0.86) + (o.signY || 0), d / 2 + 0.1); g.add(sg);
    }
    var roof = o.roof || (style === 'brick' ? 'flat' : 'gable'), rc = o.roofColor != null ? o.roofColor : (style === 'brick' ? 0x4a3a32 : 0x5a3a2c);
    if (roof === 'flat') { box(w + 0.3, 0.3, d + 0.3, M(rc), 0, h + 0.15, 0, g); box(w + 0.1, 0.25, 0.2, M(0xe8dcc0), 0, h - 0.1, d / 2 + 0.12, g); }
    else if (roof === 'gable') {
      var rh = o.roofH || min(2.2, d * 0.4), sh = new THREE.Shape(); sh.moveTo(-d / 2 - 0.25, 0); sh.lineTo(d / 2 + 0.25, 0); sh.lineTo(0, rh); sh.lineTo(-d / 2 - 0.25, 0);
      var rg = new THREE.ExtrudeGeometry(sh, { depth: w + 0.5, bevelEnabled: false }); rg.translate(0, 0, -(w + 0.5) / 2); rg.rotateY(PI / 2);
      mesh(rg, M(rc), 0, h, 0, g);
    }
    if (o.porch) g.add(K.porch({ w: w, d: o.porch === true ? 2 : o.porch, z: d / 2 }));
    g.userData.front = d / 2; K.outline(g, { maxR: 80 }); return g;
  };
  /* wooden porch with posts: K.porch({w,d,z}) */
  K.porch = function (o) {
    o = o || {}; var w = o.w || 8, d = o.d || 2, g = new THREE.Group(), n = max(2, Math.round(w / 2.2)), i;
    var pt = tex2(128, 128, function (gg) { gg.fillStyle = '#9a6b3e'; gg.fillRect(0, 0, 128, 128); for (var q = 0; q < 8; q++) { gg.fillStyle = q % 2 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.08)'; gg.fillRect(0, q * 16, 128, 16); gg.fillStyle = 'rgba(0,0,0,.45)'; gg.fillRect(0, q * 16, 128, 2); } });
    pt.repeat.set(w / 2, d / 2);
    mesh(new THREE.BoxGeometry(w, 0.2, d), [M(0x6b4a2a), M(0x6b4a2a), M(0xffffff, { map: pt }), M(0x6b4a2a), M(0x6b4a2a), M(0x6b4a2a)], 0, 0.1, d / 2, g);
    for (i = 0; i < n; i++) { var x = (i / (n - 1) - 0.5) * (w - 0.3); cyl(0.09, 0.09, 3, M(0xf6f1e4), x, 1.7, d - 0.15, g, 10); }
    box(w, 0.12, 0.12, M(0xf6f1e4), 0, 3.15, d - 0.15, g);
    g.position.z = o.z || 0; K.outline(g, { maxR: 80 }); return g;
  };
  K.church = function (o) {
    o = o || {}; var w = o.w || 6, d = o.d || 9, h = o.h || 5, g = new THREE.Group();
    g.add(K.facade({ style: 'clapboard', color: 0xf4f1e8, w: w, d: d, h: h, windows: 2, door: false, roof: 'gable', roofColor: 0x4a4a52 }));
    box(2, 4, 2, M(0xf4f1e8), 0, h + 1.6, -d / 2 + 1.2, g);
    var sp = mesh(new THREE.ConeGeometry(1.5, 3.2, 4), M(0x4a4a52), 0, h + 5.2, -d / 2 + 1.2, g); sp.rotation.y = PI / 4;
    K.outline(g, { maxR: 80 }); return g;
  };
  /* sidewalk + road strip along x: K.street({length, walk, road}) */
  K.street = function (o) {
    o = o || {}; var L = o.length || 60, wk = o.walk || 3, rd = o.road || 7, g = new THREE.Group();
    var sidewalk = tex2(128, 128, function (gg) { gg.fillStyle = '#cfc8ba'; gg.fillRect(0, 0, 128, 128); gg.fillStyle = 'rgba(0,0,0,.25)'; gg.fillRect(0, 0, 128, 3); gg.fillRect(0, 0, 3, 128); });
    sidewalk.repeat.set(L / 2.5, wk / 2.5);
    mesh(new THREE.BoxGeometry(L, 0.16, wk), [M(0xb9b2a4), M(0xb9b2a4), M(0xffffff, { map: sidewalk }), M(0xb9b2a4), M(0xb9b2a4), M(0xb9b2a4)], 0, 0.08, wk / 2, g);
    box(L, 0.1, rd, M(0x4a4d55), 0, 0.05, wk + rd / 2, g).userData.noOutline = true;
    for (var i = -L / 2 + 2; i < L / 2; i += 5) box(2.4, 0.02, 0.2, M(0xe9d77a), i, 0.11, wk + rd / 2, g).userData.noOutline = true;
    return g;
  };

  /* retro car facing +z. K.drive(car, distance) turns the wheels. */
  K.retroCar = function (o) {
    o = o || {}; var c = o.color != null ? o.color : 0x6fa89a, g = new THREE.Group(), body = M(c), dk = M(0x1d1d22), ch = M(0xdfe3e6), gl = M(0x9ec2d6, { emissive: 0x203040, emissiveIntensity: 0.5 });
    box(1.9, 0.62, 4.3, body, 0, 0.62, 0, g);   /* o.side:'R' puts the driver on the other side */
    sph(1, body, 0, 0.8, 0, g, 0.98, 0.42, 2.15).userData.noOutline = false;
    var cab = sph(1, body, 0, 1.18, -0.2, g, 0.82, 0.48, 1.25);
    box(1.45, 0.34, 1.9, gl, 0, 1.2, -0.2, g).userData.noOutline = true;
    box(2.0, 0.12, 0.2, ch, 0, 0.42, 2.2, g); box(2.0, 0.12, 0.2, ch, 0, 0.42, -2.2, g);
    sph(0.16, M(0xfff3c4, { emissive: 0xffe9a0, emissiveIntensity: 0.6 }), -0.65, 0.78, 2.12, g); sph(0.16, M(0xfff3c4, { emissive: 0xffe9a0, emissiveIntensity: 0.6 }), 0.65, 0.78, 2.12, g);
    var wh = [], R = 0.38, pos = [[-1.0, 1.35], [1.0, 1.35], [-1.0, -1.35], [1.0, -1.35]], piv = [];
    pos.forEach(function (p, i) {
      var pv = new THREE.Group(); pv.position.set(p[0], R, p[1]);
      var wg = new THREE.Group(); var t = cyl(R, R, 0.3, dk, 0, 0, 0, wg, 16); t.rotation.z = PI / 2; var hub = cyl(R * 0.5, R * 0.5, 0.32, ch, 0, 0, 0, wg, 10); hub.rotation.z = PI / 2;
      pv.add(wg); g.add(pv); wh.push(wg); if (i < 2) piv.push(pv);
    });
    /* driver: seat, steering wheel, pedals (names used by K.ride) */
    var side = o.side === 'R' ? -1 : 1, u = g.userData;
    var sw = new THREE.Group(); sw.position.set(side * 0.45, 1.0, 0.5); sw.rotation.x = -0.9; g.add(sw);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 20), dk); sw.add(ring);
    cyl(0.03, 0.03, 0.4, dk, 0, 0, -0.2, sw, 8).rotation.x = PI / 2;
    function anc(x, y, z, par) { var a = new THREE.Object3D(); a.position.set(x, y, z); (par || g).add(a); return a; }
    u.kind = 'car'; u.steerPivots = piv; u.steerWheel = sw;
    u.seat = anc(side * 0.45, 0.62, -0.05); u.handL = anc(-0.2, 0, 0, sw); u.handR = anc(0.2, 0, 0, sw);
    u.footL = anc(side * 0.45 - 0.1, 0.34, 0.8); u.footR = anc(side * 0.45 + 0.1, 0.34, 0.8);
    g.userData.wheels = wh; g.userData.r = R; K.outline(g, { maxR: 80 }); return g;
  };

  /* =====================================================================
     PROPS  K.prop(kind, opts)
     ===================================================================== */
  K.prop = function (kind, o) {
    o = o || {}; var g = new THREE.Group(), wood = M(o.color != null ? o.color : 0x7a5030), i;
    if (kind === 'broom') {
      cyl(0.02, 0.02, 1.5, wood, 0, 0, 0, g, 8);
      var br = mesh(new THREE.CylinderGeometry(0.05, 0.16, 0.34, 10), M(0xd9b44a), 0, -0.8, 0, g); br.scale.z = 0.5;
      cyl(0.055, 0.055, 0.06, M(0x6b4a2a), 0, -0.62, 0, g, 10).scale.z = 0.5;
    } else if (kind === 'desk') {
      box(2.2, 0.1, 1.1, wood, 0, 0.8, 0, g);
      for (i = 0; i < 2; i++) { box(0.7, 0.72, 0.95, wood, (i ? 1 : -1) * 0.75, 0.4, 0, g); box(0.5, 0.2, 0.02, M(0x4a3020), (i ? 1 : -1) * 0.75, 0.55, 0.49, g); }
      box(0.6, 0.12, 0.2, M(0xc9a227), 0, 0.92, 0.35, g);
    } else if (kind === 'chair') {
      box(0.55, 0.08, 0.55, wood, 0, 0.5, 0, g); box(0.55, 0.7, 0.08, wood, 0, 0.9, -0.25, g);
      for (i = 0; i < 4; i++) cyl(0.04, 0.04, 0.5, wood, (i % 2 ? 1 : -1) * 0.22, 0.25, (i < 2 ? 1 : -1) * 0.22, g, 6);
    } else if (kind === 'bookshelf') {
      var w = o.w || 3, h = o.h || 3, bt = canvasTex(512, floor(512 * h / w), function (gg, cw, chh) {
        gg.fillStyle = '#2a1a10'; gg.fillRect(0, 0, cw, chh); var rows = 5, cs = ['#7a1f1f', '#1f4a2f', '#1f2f5a', '#6b4a1f', '#5a1f4a', '#c9a227', '#2a3a3a'];
        for (var r = 0; r < rows; r++) { var y0 = r * chh / rows + 6, hh = chh / rows - 14, x = 8; while (x < cw - 12) { var bw = 10 + Math.floor(rand() * 16); gg.fillStyle = cs[Math.floor(rand() * cs.length)]; gg.fillRect(x, y0 + rand() * 10, bw, hh); x += bw + 2; } gg.fillStyle = '#4a2f1a'; gg.fillRect(0, (r + 1) * chh / rows - 8, cw, 8); }
      });
      var shelf = slab(w, h, 0.4, lit(bt), M(0x4a2f1a)); shelf.position.y = h / 2; g.add(shelf);
    } else if (kind === 'globe') {
      sph(0.3, M(0x3d7fb0), 0, 0.7, 0, g); sph(0.1, M(0x5a9a4a), 0.14, 0.78, 0.22, g); cyl(0.2, 0.25, 0.08, M(0x4a2f1a), 0, 0.2, 0, g, 12); cyl(0.02, 0.02, 0.4, M(0x4a2f1a), 0, 0.42, 0, g, 6);
    } else if (kind === 'jar') {
      cyl(0.14, 0.14, 0.26, M(0xd8ecf0, { opacity: 0.85 }), 0, 0.13, 0, g, 14); cyl(0.145, 0.145, 0.05, M(0xd9b44a), 0, 0.28, 0, g, 14);
      var lb = box(0.2, 0.1, 0.02, M(0xffffff, { map: canvasTex(128, 64, function (gg) { gg.fillStyle = '#fff'; gg.fillRect(0, 0, 128, 64); gg.fillStyle = '#2b2118'; gg.font = 'bold 26px ' + FONT; gg.textAlign = 'center'; gg.fillText(o.label || 'SAVINGS', 64, 40); }) }), 0, 0.12, 0.14, g);
    } else if (kind === 'bench') {
      for (i = 0; i < 3; i++) box(1.6, 0.05, 0.12, wood, 0, 0.5, -0.15 + i * 0.15, g);
      box(1.6, 0.4, 0.05, wood, 0, 0.8, -0.3, g); box(0.06, 0.5, 0.5, M(0x1d3a2a), -0.7, 0.25, 0, g); box(0.06, 0.5, 0.5, M(0x1d3a2a), 0.7, 0.25, 0, g);
    } else if (kind === 'mailbox') {
      cyl(0.05, 0.05, 1.1, M(0x555555), 0, 0.55, 0, g, 8); box(0.34, 0.26, 0.52, M(o.color != null ? o.color : 0x2f5a3f), 0, 1.2, 0, g);
    } else if (kind === 'gaspump') {
      box(0.6, 1.4, 0.5, M(0xc8302a), 0, 0.7, 0, g); box(0.5, 0.35, 0.4, M(0xfdf4d2, { emissive: 0xffe9a0, emissiveIntensity: 0.4 }), 0, 1.55, 0, g); sph(0.3, M(0xf5f0e6), 0, 1.82, 0, g, 1, 0.5, 0.8); box(0.7, 0.1, 0.6, M(0x777777), 0, 0.05, 0, g);
    } else if (kind === 'lamp') {
      cyl(0.05, 0.08, 4.2, M(0x2a3a2f), 0, 2.1, 0, g, 8); sph(0.2, M(0xfff3c4, { emissive: 0xffe9a0, emissiveIntensity: 0.8 }), 0, 4.3, 0, g);
    } else if (kind === 'flagpole') {
      cyl(0.05, 0.06, 7, M(0xd6d6d6), 0, 3.5, 0, g, 8); sph(0.1, M(0xc9a227), 0, 7.05, 0, g);
      var fl = K.cloth(1.6, 1.0, 0xffffff, 'x'); fl.material = M(0xffffff, { map: canvasTex(160, 100, function (gg) { for (var s = 0; s < 7; s++) { gg.fillStyle = s % 2 ? '#fff' : '#c8302a'; gg.fillRect(0, s * 100 / 7, 160, 100 / 7 + 1); } gg.fillStyle = '#25396b'; gg.fillRect(0, 0, 70, 56); }), side: THREE.DoubleSide }); fl.position.set(0.85, 6.4, 0); g.add(fl); g.userData.flag = fl;
    } else if (kind === 'meter') {
      cyl(0.04, 0.04, 1.1, M(0x555555), 0, 0.55, 0, g, 8); box(0.22, 0.34, 0.16, M(0x8a8f96), 0, 1.25, 0, g);
    } else if (kind === 'hydrant') {
      cyl(0.16, 0.18, 0.7, M(0xc8302a), 0, 0.35, 0, g, 10); sph(0.17, M(0xc8302a), 0, 0.72, 0, g); cyl(0.07, 0.07, 0.5, M(0xc8302a), 0, 0.45, 0, g, 8).rotation.z = PI / 2;
    } else if (kind === 'crate') {
      box(0.7, 0.7, 0.7, wood, 0, 0.35, 0, g);
    } else if (kind === 'barrel') {
      cyl(0.3, 0.3, 0.8, wood, 0, 0.4, 0, g, 12); cyl(0.31, 0.31, 0.05, M(0x2a2a2a), 0, 0.2, 0, g, 12); cyl(0.31, 0.31, 0.05, M(0x2a2a2a), 0, 0.6, 0, g, 12);
    } else { box(0.5, 0.5, 0.5, wood, 0, 0.25, 0, g); }
    K.outline(g); return g;
  };


  /* =====================================================================
     ROOMS  K.room({kind:'office'|'library'|'shop'|'empty', w:6, d:5, h:3, wall, floor})
     A room that is open toward +z (the camera side): floor, 3 walls, window, door and furniture.
     ===================================================================== */
  K.rug = function (o) {
    o = o || {}; var w = o.w || 2.4, d = o.d || 1.6, c1 = o.color != null ? hex(o.color) : '#7a1f2a', c2 = o.trim != null ? hex(o.trim) : '#d9b44a';
    var t = canvasTex(256, floor(256 * d / w), function (g, cw, ch) {
      g.fillStyle = c1; g.fillRect(0, 0, cw, ch); g.strokeStyle = c2; g.lineWidth = 10; g.strokeRect(10, 10, cw - 20, ch - 20);
      g.lineWidth = 4; g.strokeRect(28, 28, cw - 56, ch - 56); g.fillStyle = c2; g.beginPath(); g.moveTo(cw / 2, ch * 0.25); g.lineTo(cw * 0.7, ch / 2); g.lineTo(cw / 2, ch * 0.75); g.lineTo(cw * 0.3, ch / 2); g.closePath(); g.fill();
    });
    var m = mesh(new THREE.BoxGeometry(w, 0.02, d), [M(c1), M(c1), M(0xffffff, { map: t }), M(c1), M(c1), M(c1)]); m.position.y = 0.012; K.outline(m); return m;
  };
  K.frame = function (o) {
    o = o || {}; var s = K.sign({ lines: o.lines || [o.text || 'FRAME'], w: o.w || 0.9, h: o.h || 0.6, bg: o.bg != null ? o.bg : 0xf4ead0, fg: o.fg != null ? o.fg : 0x2b2118, border: 0x7a5a30, frame: 0x5a3a1c, depth: 0.05 }); return s;
  };
  K.shelfGoods = function (o) {
    o = o || {}; var w = o.w || 3, h = o.h || 2.4;
    var tx = canvasTex(512, floor(512 * h / w), function (g, cw, ch) {
      g.fillStyle = '#4a2f1a'; g.fillRect(0, 0, cw, ch); var rows = 4, cs = ['#c8302a', '#2f6db3', '#d9b44a', '#3a9a6a', '#f2e6c8', '#8a5a9a'], r, x;
      for (r = 0; r < rows; r++) {
        var y0 = r * ch / rows + 8, hh = ch / rows - 22; g.fillStyle = '#2a1a10'; g.fillRect(0, (r + 1) * ch / rows - 12, cw, 12);
        x = 10; while (x < cw - 30) {
          var bw = 22 + floor(rand() * 22), bh = hh * (0.55 + rand() * 0.4), kind = floor(rand() * 3), c = cs[floor(rand() * cs.length)];
          g.fillStyle = c; if (kind === 0) { g.fillRect(x, y0 + hh - bh, bw, bh); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 3, y0 + hh - bh + 6, bw - 6, 8); }
          else if (kind === 1) { g.beginPath(); g.arc(x + bw / 2, y0 + hh - bw / 2, bw / 2, 0, PI * 2); g.fill(); g.fillRect(x + bw * 0.3, y0 + hh - bw - 10, bw * 0.4, 12); }
          else { g.fillRect(x, y0 + hh - bh * 0.8, bw, bh * 0.8); g.fillStyle = '#fff'; g.fillRect(x + 4, y0 + hh - bh * 0.8 + 10, bw - 8, 14); }
          x += bw + 6;
        }
      }
    });
    var shelf = slab(w, h, 0.4, lit(tx), M(0x4a2f1a)); shelf.position.y = h / 2; var g = new THREE.Group(); g.add(shelf); K.outline(g); return g;
  };
  K.room = function (o) {
    o = o || {}; var kind = o.kind || 'office', w = o.w || 6, d = o.d || 5, h = o.h || 3, g = new THREE.Group();
    var wallC = o.wall != null ? o.wall : (kind === 'office' ? 0x8fa3b8 : kind === 'library' ? 0xb8996b : 0xe8d9a8), floorC = o.floor != null ? o.floor : 0x7a5030;
    var ft = tex2(128, 128, function (gg) { gg.fillStyle = hex(floorC); gg.fillRect(0, 0, 128, 128); for (var q = 0; q < 8; q++) { gg.fillStyle = q % 2 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.06)'; gg.fillRect(0, q * 16, 128, 16); gg.fillStyle = 'rgba(0,0,0,.4)'; gg.fillRect(0, q * 16, 128, 2); } });
    ft.repeat.set(w / 2, d / 2);
    var fl = mesh(new THREE.BoxGeometry(w, 0.1, d), [M(floorC), M(floorC), M(0xffffff, { map: ft }), M(floorC), M(floorC), M(floorC)], 0, -0.05, 0, g);
    var wm = M(wallC), trim = M(0xf2ead8);
    box(w, h, 0.15, wm, 0, h / 2, -d / 2, g); box(0.15, h, d, wm, -w / 2, h / 2, 0, g); box(0.15, h, d, wm, w / 2, h / 2, 0, g);
    box(w, 0.14, 0.05, trim, 0, 0.07, -d / 2 + 0.1, g); box(0.05, 0.14, d, trim, -w / 2 + 0.1, 0.07, 0, g); box(0.05, 0.14, d, trim, w / 2 - 0.1, 0.07, 0, g);
    box(w, 0.9, 0.06, M(darkenHex(wallC, 0.82)), 0, 0.45, -d / 2 + 0.1, g);
    if (o.ceiling) box(w, 0.12, d, wm, 0, h, 0, g);
    var win = new THREE.Group(); box(1.2, 1.4, 0.08, trim, 0, 0, 0, win); box(1.0, 1.2, 0.1, M(0xbfe0ff, { emissive: 0xa0c8f0, emissiveIntensity: 0.7 }), 0, 0, 0.01, win).userData.noOutline = true; box(0.05, 1.2, 0.12, trim, 0, 0, 0.02, win); box(1.0, 0.05, 0.12, trim, 0, 0, 0.02, win); win.position.set(w * 0.28, h * 0.58, -d / 2 + 0.12); g.add(win);
    var prop = function (kindName, x, z, ry, po) { var p = K.prop(kindName, po); p.position.set(x, 0, z); p.rotation.y = ry || 0; g.add(p); return p; };
    if (kind === 'office') {
      var rg_ = K.rug({ w: 2.6, d: 1.8 }); rg_.position.set(0, 0.012, 0.2); g.add(rg_);
      var desk = prop('desk', 0, -d * 0.2, 0); var ch2 = prop('chair', 0, -d * 0.2 - 0.95, PI);
      var plate = K.sign({ lines: [o.plate || 'ATTORNEY AT LAW'], w: 0.7, h: 0.14, bg: 0xc9a227, fg: 0x2b1a08, depth: 0.04 }); plate.position.set(0, 0.97, -d * 0.2 + 0.4); g.add(plate);
      var s1 = K.prop('bookshelf', { w: 2, h: 2.6 }); s1.position.set(-w * 0.28, 0, -d / 2 + 0.3); g.add(s1); var s2 = K.prop('bookshelf', { w: 2, h: 2.6 }); s2.position.set(0, 0, -d / 2 + 0.3); g.add(s2);
      var lampB = cyl(0.12, 0.14, 0.04, M(0x2f5a3f), -0.7, 0.87, -d * 0.2, g, 12); sph(0.16, M(0x2f5a3f), -0.7, 1.08, -d * 0.2, g, 1, 0.7, 1); var fr = K.frame({ lines: [o.frameText || 'LAW DEGREE'], w: 0.9, h: 0.65 }); fr.position.set(w * 0.3, 1.7, -d / 2 + 0.2); g.add(fr);
    } else if (kind === 'library') {
      for (var i = 0; i < 3; i++) { var sh = K.prop('bookshelf', { w: 2, h: 3 }); sh.position.set(-w / 2 + 1.1 + i * 2.05, 0, -d / 2 + 0.3); g.add(sh); }
      var sl = K.prop('bookshelf', { w: 3, h: 3 }); sl.rotation.y = PI / 2; sl.position.set(-w / 2 + 0.3, 0, 0); g.add(sl);
      prop('desk', w * 0.18, d * 0.1, 0); prop('chair', w * 0.18, d * 0.1 - 0.85, PI); prop('globe', w * 0.18 + 0.7, d * 0.1, 0);
      var rg_ = K.rug({ w: 2.2, d: 1.5, color: 0x2f4a6b }); rg_.position.set(w * 0.18, 0.012, d * 0.12); g.add(rg_);
      if (K.ladder) { var lad = K.ladder({ h: 2.8 }); lad.position.set(-w / 2 + 2.2, 0, -d / 2 + 0.55); g.add(lad); }
      var ps = K.sign({ lines: [o.plate || 'PUBLIC LIBRARY'], w: 2.2, h: 0.5, bg: 0x1f3d2b, fg: 0xf0d27a, border: 0xc9a227, depth: 0.06 }); ps.position.set(0, h - 0.5, -d / 2 + 0.2); g.add(ps);
    } else if (kind === 'shop') {
      var gs = K.shelfGoods({ w: 3, h: 2.4 }); gs.position.set(-w * 0.22, 0, -d / 2 + 0.3); g.add(gs); var gs2 = K.shelfGoods({ w: 3, h: 2.4 }); gs2.position.set(w * 0.22, 0, -d / 2 + 0.3); g.add(gs2);
      var ctr = box(3, 1, 0.7, M(0x7a5030), 0, 0.5, d * 0.1, g); box(3.1, 0.08, 0.8, M(0xd9c9a0), 0, 1.04, d * 0.1, g); box(0.4, 0.3, 0.35, M(0x2a2a2a), 0.9, 1.23, d * 0.1, g);
      var jar = K.prop('jar', { label: o.jarLabel || 'SAVINGS' }); jar.position.set(-0.8, 1.08, d * 0.1); g.add(jar);
      var ss = K.sign({ lines: [o.plate || 'DRY GOODS'], w: 2.2, h: 0.5, bg: 0x1f3d2b, fg: 0xf0d27a, border: 0xc9a227, depth: 0.06 }); ss.position.set(0, h - 0.5, -d / 2 + 0.2); g.add(ss);
    }
    K.outline(g, { maxR: 120 }); g.userData.size = [w, d, h]; return g;
  };
  function darkenHex(c, k) { var o = new THREE.Color(c); o.multiplyScalar(k); return o.getHex(); }

  /* =====================================================================
     CAPTIONS  K.toonCaptions([{t0,t1,text, words:[[t0,t1,'w'],..]}], {mode:'word'|'pair'|'line', y, size, color, active, stroke})
     One word at a time, heavy font, thick black outline, pop-in. Hindi (Devanagari) works.
     words:[[t0,t1,'word']] lets you match the voice exactly; without it the time is shared by letters.
     ===================================================================== */
  K.toonCaptions = function (lines, o) {
    o = o || {};
    var mode = o.mode || 'word', sc = min(1, 1000 / max(app.W, app.H)), W = Math.round(app.W * sc), H = Math.round(app.H * sc);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var g = cv.getContext('2d');
    var tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    var q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { m: { value: tex } }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv;void main(){gl_Position=vec4(position.xy,0.,1.);vUv=position.xy*.5+.5;}',
      fragmentShader: 'uniform sampler2D m;varying vec2 vUv;void main(){gl_FragColor=texture2D(m,vUv);}'
    }));
    q.frustumCulled = false; q.renderOrder = 998; q.userData.overlay = true; q.userData.b = true; scene.add(q);
    var ws = [];   /* flat word list: {t0,t1,text,li,wi} */
    lines.forEach(function (l, li) {
      if (l.words) { l.words.forEach(function (w, wi) { ws.push({ t0: w[0], t1: w[1], text: w[2], li: li, wi: wi }); }); return; }
      var arr = String(l.text).split(/\s+/).filter(Boolean), tot = 0, acc = l.t0, span = l.t1 - l.t0;
      arr.forEach(function (w) { tot += max(2, w.length + 1); });
      arr.forEach(function (w, wi) { var d = span * max(2, w.length + 1) / tot; ws.push({ t0: acc, t1: acc + d, text: w, li: li, wi: wi }); acc += d; });
    });
    var base = min(W, H), px = (o.size || 0.085) * base * (app.W < app.H ? 1.25 : 1), y = H * (o.y == null ? 0.7 : o.y), was = false;
    var col = o.color || '#ffffff', act = o.active || '#ffe14a', stroke = o.stroke || '#000000', sw = o.strokeW == null ? 0.24 : o.strokeW;
    function back(x) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
    function draw(text, cx, size, color, shadow) {
      g.font = '900 ' + Math.round(size) + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = size * sw; g.strokeStyle = stroke;
      if (shadow) { g.save(); g.translate(0, size * 0.07); g.strokeText(text, cx, y); g.restore(); }
      g.strokeText(text, cx, y); g.fillStyle = color; g.fillText(text, cx, y);
    }
    app.onUpdate(function (t) {
      var cur = -1, i;
      for (i = 0; i < ws.length; i++) if (t >= ws[i].t0 && t < ws[i].t1 + 0.04) { cur = i; if (t < ws[i].t1) break; }
      if (cur < 0) { if (was) { g.clearRect(0, 0, W, H); tex.needsUpdate = true; was = false; } return; }
      var w = ws[cur], age = t - w.t0, s = 0.62 + 0.38 * back(min(1, age / 0.16));
      g.clearRect(0, 0, W, H);
      if (mode === 'word') {
        var size = px * s; g.font = '900 ' + Math.round(size) + 'px ' + FONT; var mw = g.measureText(w.text).width; if (mw > W * 0.92) size *= W * 0.92 / mw;
        draw(w.text, W / 2, size, col, true);
      } else {
        var grp = [], gi = mode === 'pair' ? 2 : (o.maxWords || 4), a = floor(w.wi / gi) * gi, k;
        for (k = 0; k < ws.length; k++) if (ws[k].li === w.li && ws[k].wi >= a && ws[k].wi < a + gi) grp.push(ws[k]);
        var sz = px * 0.8; g.font = '900 ' + Math.round(sz) + 'px ' + FONT;
        var txt = grp.map(function (x) { return x.text; }).join(' '), tw = g.measureText(txt).width; if (tw > W * 0.92) sz *= W * 0.92 / tw;
        g.font = '900 ' + Math.round(sz) + 'px ' + FONT; var gap = g.measureText(' ').width, tot2 = 0; grp.forEach(function (x) { x.mw = g.measureText(x.text).width; tot2 += x.mw; }); tot2 += gap * (grp.length - 1);
        var cx = (W - tot2) / 2;
        grp.forEach(function (x) { var isC = x === w, sc2 = isC ? s : 1; draw(x.text, cx + x.mw / 2, sz * sc2, isC ? act : col, true); cx += x.mw + gap; });
      }
      tex.needsUpdate = true; was = true;
    });
    return q;
  };
});
