/* =====================================================================
   Modo 3D  -  TOON FX   (file 5: modo-toon-fx.js)
   ---------------------------------------------------------------------
   Post-processing that sits ON TOP of the old film pipeline (bloom, DOF, grade
   keep working). One call switches things on:

     K.fx({ ssao:0.8, ssaoRadius:0.6,      // soft dark corners (screen-space ambient occlusion)
            motionBlur:0.6,                 // blur along movement (camera + moving objects)
            rays:0.5, flare:0.5,            // sun shafts + lens flare (needs a sun = K.light())
            chroma:0.0, sharpen:0.0,        // colour fringe / sharpen
            res:0.5 })                      // quality of the helper picture (0.5 = half size)

     K.fxPass(glsl, uniforms)               // your own full-screen shader pass (a mini "EffectComposer")
                                            // glsl must define:  vec3 effect(vec2 uv, vec3 col){...}
                                            // free helpers: tap(vec2), uTime, uRes

   Everything is optional and safe: if a shader does not compile on a phone, the fx
   switch themselves off and the normal picture is drawn.
   Needs modo-toon-core.js (loaded before this file).
   ===================================================================== */
(window.ModoExt = window.ModoExt || []).push(function (K, ctx) {
  'use strict';
  var THREE = ctx.THREE, app = ctx.app, scene = ctx.scene, camera = ctx.camera, renderer = ctx.renderer;
  if (!K._toon) return;

  var F = {
    cfg: null, off: false, checked: false, passes: [], curT: 0, tCall: null, ci: 0, vp: [], valid: false,
    prevFrameT: -1e9, rt: {}, M: null, updater: false, sunLight: null, img: null
  };
  var QV = 'varying vec2 vUv;void main(){gl_Position=vec4(position.xy,0.,1.);vUv=position.xy*.5+.5;}';

  var reset0 = K._reset;
  K._reset = function () {
    if (reset0) reset0.apply(K, arguments);
    F.cfg = null; F.passes = []; F.vp = []; F.tCall = null; F.prevFrameT = -1e9; F.valid = false; F.sunLight = null; F.updater = false;
  };

  function ensureUpdater() {
    if (F.updater) return; F.updater = true;
    app.onUpdate(function (t) { F.curT = t; });
  }

  /* ---------------- public API ---------------- */
  K.fx = function (o) {
    o = o || {};
    F.cfg = {
      ssao: o.ssao == null ? 0 : o.ssao, ssaoRadius: o.ssaoRadius || 0.6, motionBlur: o.motionBlur == null ? 0 : o.motionBlur,
      rays: o.rays == null ? 0 : o.rays, flare: o.flare == null ? 0 : o.flare, chroma: o.chroma || 0, sharpen: o.sharpen || 0,
      res: o.res || 0.5, rayColor: o.rayColor == null ? 0xffd9a0 : o.rayColor
    };
    ensureUpdater();
  };
  K.fxPass = function (glsl, uniforms) {
    ensureUpdater();
    var head = 'uniform sampler2D tDiffuse;uniform float uTime;uniform vec2 uRes;varying vec2 vUv;vec3 tap(vec2 p){return texture2D(tDiffuse,p).rgb;}\n';
    var u = { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } }, k;
    for (k in (uniforms || {})) u[k] = uniforms[k];
    var m = new THREE.ShaderMaterial({
      uniforms: u, vertexShader: QV, depthTest: false, depthWrite: false,
      fragmentShader: head + glsl + '\nvoid main(){gl_FragColor=vec4(effect(vUv,tap(vUv)),1.0);}'
    });
    F.passes.push({ mat: m });
    if (!F.cfg) F.cfg = { ssao: 0, ssaoRadius: 0.6, motionBlur: 0, rays: 0, flare: 0, chroma: 0, sharpen: 0, res: 0.5, rayColor: 0xffd9a0, passOnly: true };
    return m;
  };

  /* ---------------- shaders ---------------- */
  var G_VS = [
    'uniform mat4 uPrevVP;uniform mat4 uPrevModel;uniform float uMax;',
    'varying vec2 vVel;varying float vZ;',
    '#include <common>',
    '#include <skinning_pars_vertex>',
    'void main(){',
    ' #include <skinbase_vertex>',
    ' #include <begin_vertex>',
    ' #include <skinning_vertex>',
    ' vec4 lp=vec4(transformed,1.0);',
    ' #ifdef USE_INSTANCING',
    '  lp=instanceMatrix*lp;',
    ' #endif',
    ' vec4 mv=modelViewMatrix*lp;',
    ' vec4 cur=projectionMatrix*mv;',
    ' vec4 prv=uPrevVP*uPrevModel*lp;',
    ' vec2 a=cur.xy/cur.w;vec2 b=prv.xy/prv.w;',
    ' vVel=(a-b)*0.5;vZ=-mv.z;',
    ' gl_Position=cur;',
    '}'
  ].join('\n');
  var G_FS = [
    'uniform float uFar;uniform float uMax;uniform float uValid;varying vec2 vVel;varying float vZ;',
    'void main(){',
    ' vec2 e=clamp(vVel*uValid/uMax*0.5+0.5,0.0,1.0);',
    ' float d=clamp(vZ/uFar,0.0,1.0);',
    ' float hi=floor(d*255.0)/255.0;float lo=fract(d*255.0);',
    ' gl_FragColor=vec4(e,hi,lo);',
    '}'
  ].join('\n');

  var AO_FS = [
    'uniform sampler2D tG;uniform float uFar;uniform float uRad;uniform float uP;uniform float uAsp;uniform float uBias;varying vec2 vUv;',
    'float dep(vec2 uv){vec4 s=texture2D(tG,uv);return (s.b+s.a/255.0)*uFar;}',
    'float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715))));}',
    'void main(){',
    ' float z0=dep(vUv);',
    ' if(z0>=uFar*0.995){gl_FragColor=vec4(1.0);return;}',
    ' float rs=min(uRad*uP/z0,0.12);',
    ' float ang=ign(gl_FragCoord.xy)*6.2831853;float occ=0.0;',
    ' for(int i=0;i<14;i++){',
    '  float fi=float(i);float r=(fi+0.5)/14.0;float a=ang+fi*2.399963;',
    '  vec2 off=vec2(cos(a)/uAsp,sin(a))*r*rs;',
    '  float z1=dep(vUv+off);float dz=z0-z1;',
    '  if(dz>uBias&&dz<uRad){occ+=1.0-dz/uRad;}',
    ' }',
    ' float ao=1.0-min(1.0,occ/14.0*2.2);',
    ' gl_FragColor=vec4(vec3(ao),1.0);',
    '}'
  ].join('\n');

  var C_FS = [
    'uniform sampler2D tImg;uniform sampler2D tG;uniform sampler2D tAO;',
    'uniform vec2 uRes;uniform float uFar;uniform float uMax;uniform float uAsp;',
    'uniform float uMB;uniform float uAO;uniform float uRays;uniform float uFlare;uniform float uChroma;uniform float uSharp;',
    'uniform vec2 uSun;uniform float uSunOn;uniform vec3 uRayCol;varying vec2 vUv;',
    'float dep(vec2 uv){vec4 s=texture2D(tG,uv);return s.b+s.a/255.0;}',
    'vec2 vel(vec2 uv){return (texture2D(tG,uv).rg-0.5)*2.0*uMax;}',
    'vec3 samp(vec2 p){',
    ' if(uChroma>0.0){vec2 o=(p-0.5)*uChroma;return vec3(texture2D(tImg,p+o).r,texture2D(tImg,p).g,texture2D(tImg,p-o).b);}',
    ' return texture2D(tImg,p).rgb;',
    '}',
    'void main(){',
    ' vec2 uv=vUv;vec3 col;',
    ' if(uMB>0.001){',
    '  vec2 v=vel(uv)*uMB;vec3 acc=vec3(0.0);',
    '  for(int i=0;i<10;i++){float k=float(i)/9.0-0.5;acc+=samp(uv+v*k);}',
    '  col=acc/10.0;',
    ' } else col=samp(uv);',
    ' if(uSharp>0.0){vec2 px=1.0/uRes;vec3 n=samp(uv+vec2(px.x,0.0))+samp(uv-vec2(px.x,0.0))+samp(uv+vec2(0.0,px.y))+samp(uv-vec2(0.0,px.y));col+= (col-n*0.25)*uSharp;}',
    ' if(uAO>0.001){',
    '  vec2 px=1.5/uRes;',
    '  float ao=texture2D(tAO,uv).r*0.4+texture2D(tAO,uv+vec2(px.x,0.0)).r*0.15+texture2D(tAO,uv-vec2(px.x,0.0)).r*0.15+texture2D(tAO,uv+vec2(0.0,px.y)).r*0.15+texture2D(tAO,uv-vec2(0.0,px.y)).r*0.15;',
    '  col*=mix(vec3(1.0),mix(vec3(0.28,0.24,0.32),vec3(1.0),ao),uAO);',
    ' }',
    ' if(uRays>0.001&&uSunOn>0.5){',
    '  vec2 st=(uSun-uv)/32.0*0.9;vec2 p=uv;float acc=0.0;float dec=1.0;',
    '  for(int i=0;i<32;i++){',
    '   p+=st;float sky=step(0.995,dep(p));vec3 sc=texture2D(tImg,p).rgb;float lum=dot(sc,vec3(0.3333));',
    '   acc+=sky*smoothstep(0.55,1.0,lum)*dec;dec*=0.955;',
    '  }',
    '  col+=uRayCol*acc/32.0*uRays*2.5;',
    ' }',
    ' if(uFlare>0.001&&uSunOn>0.5){',
    '  vec2 sc=clamp(uSun,0.001,0.999);',
    '  float vis=step(0.995,dep(sc))*step(0.0,uSun.x)*step(uSun.x,1.0)*step(0.0,uSun.y)*step(uSun.y,1.0);',
    '  vec2 c=vec2(0.5);vec2 d=uSun-c;vec3 fl=vec3(0.0);',
    '  for(int i=0;i<4;i++){',
    '   float fi=float(i);vec2 pos=c-d*(0.35+fi*0.4);',
    '   float r=length((uv-pos)*vec2(uAsp,1.0));float rad=0.04+0.025*fi;',
    '   vec3 tint=fi<1.0?vec3(1.0,0.7,0.4):(fi<2.0?vec3(0.5,0.8,1.0):(fi<3.0?vec3(0.9,0.5,0.9):vec3(0.6,1.0,0.6)));',
    '   fl+=tint*smoothstep(rad,rad*0.55,r)*0.18;',
    '  }',
    '  float rs=length((uv-uSun)*vec2(uAsp,1.0));',
    '  fl+=vec3(1.0,0.85,0.6)*exp(-rs*8.0)*0.55;',
    '  col+=fl*vis*uFlare;',
    ' }',
    ' gl_FragColor=vec4(col,1.0);',
    '}'
  ].join('\n');

  /* ---------------- helpers ---------------- */
  function mats() {
    if (F.M) return F.M;
    var M = {};
    M.g = new THREE.ShaderMaterial({
      uniforms: { uPrevVP: { value: new THREE.Matrix4() }, uPrevModel: { value: new THREE.Matrix4() }, uFar: { value: 100 }, uMax: { value: 0.15 }, uValid: { value: 0 } },
      vertexShader: G_VS, fragmentShader: G_FS, blending: THREE.NoBlending, transparent: false, side: THREE.DoubleSide
    });
    M.g.skinning = true;
    M.ao = new THREE.ShaderMaterial({
      uniforms: { tG: { value: null }, uFar: { value: 100 }, uRad: { value: 0.6 }, uP: { value: 1 }, uAsp: { value: 1 }, uBias: { value: 0.03 } },
      vertexShader: QV, fragmentShader: AO_FS, depthTest: false, depthWrite: false
    });
    M.c = new THREE.ShaderMaterial({
      uniforms: {
        tImg: { value: null }, tG: { value: null }, tAO: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uFar: { value: 100 }, uMax: { value: 0.15 }, uAsp: { value: 1 },
        uMB: { value: 0 }, uAO: { value: 0 }, uRays: { value: 0 }, uFlare: { value: 0 }, uChroma: { value: 0 }, uSharp: { value: 0 },
        uSun: { value: new THREE.Vector2(0.5, 0.5) }, uSunOn: { value: 0 }, uRayCol: { value: new THREE.Color(0xffd9a0) }
      },
      vertexShader: QV, fragmentShader: C_FS, depthTest: false, depthWrite: false
    });
    F.scene = new THREE.Scene(); F.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    F.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), M.c); F.quad.frustumCulled = false; F.scene.add(F.quad);
    F.img = new THREE.CanvasTexture(renderer.domElement); F.img.minFilter = F.img.magFilter = THREE.LinearFilter; F.img.generateMipmaps = false;
    return (F.M = M);
  }
  function rtGet(key, w, h, o) {
    var k = w + 'x' + h, e = F.rt[key];
    if (e && e.k === k) return e.r;
    if (e) e.r.dispose();
    var r = new THREE.WebGLRenderTarget(w, h, o); F.rt[key] = { k: k, r: r }; return r;
  }
  function quad(mat, target) {
    F.quad.material = mat; renderer.setRenderTarget(target); renderer.render(F.scene, F.cam);
  }
  function upload() {
    F.img.needsUpdate = true;
    if (typeof renderer.initTexture === 'function') renderer.initTexture(F.img);
    else { var r = rtGet('dummy', 2, 2, {}); F.M.c.uniforms.tImg.value = F.img; quad(F.M.c, r); }
  }
  function shaderFailed() {
    var p = renderer.info && renderer.info.programs;
    return !!p && p.some(function (x) { return x.diagnostics && x.diagnostics.runnable === false; });
  }
  /* previous-frame matrix of each object (for motion blur) */
  function track(o) {
    var u = o.userData, s = u._fx;
    if (!s) s = u._fx = { cur: o.matrixWorld.clone(), prev: o.matrixWorld.clone(), t: F.curT };
    if (s.t !== F.curT) { s.prev.copy(s.cur); s.t = F.curT; }
    s.cur.copy(o.matrixWorld);
    return s.prev;
  }
  function bef() {
    var m = F.M.g; m.uniforms.uPrevModel.value.copy(track(this)); m.uniformsNeedUpdate = true;
  }

  /* picture of depth + movement of every pixel (RGBA8: velocity x,y + 16 bit depth) */
  function gPass(gw, gh, t) {
    var M = mats(), rt = rtGet('g', gw, gh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RGBAFormat, depthBuffer: true });
    if (F.tCall !== t) { F.tCall = t; F.ci = 0; var dtv = t - F.prevFrameT; F.valid = dtv > 0 && dtv < 2.5 / Math.max(1, app.fps || 30); F.prevFrameT = t; }
    else F.ci++;
    camera.updateMatrixWorld(true);
    var vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    var rec = F.vp[F.ci] || (F.vp[F.ci] = { prev: new THREE.Matrix4(), cur: new THREE.Matrix4(), t: null });
    if (rec.t === null) rec.cur.copy(vp);
    if (rec.t !== t) { rec.prev.copy(rec.cur); rec.t = t; }
    rec.cur.copy(vp);
    F.far = Math.min(camera.far || 150, 150);
    var u = M.g.uniforms; u.uPrevVP.value.copy(rec.prev); u.uFar.value = F.far; u.uValid.value = F.valid ? 1 : 0;
    var hid = [], hooks = [];
    scene.traverse(function (o) {
      if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine) || !o.visible) return;
      var ud = o.userData || {}, mt = o.material;
      var skip = ud.hull || ud.overlay || o.isSprite || o.isPoints || o.isLine ||
        (mt && !Array.isArray(mt) && ((mt.isShaderMaterial && mt.side === THREE.BackSide) || (mt.transparent && mt.opacity < 0.5)));
      if (skip) { o.visible = false; hid.push(o); }
      else if (o.isMesh) { hooks.push([o, o.onBeforeRender]); o.onBeforeRender = bef; }
    });
    var oc = new THREE.Color(), oa = renderer.getClearAlpha();
    renderer.getClearColor(oc);
    var bg = scene.background, fg = scene.fog, om = scene.overrideMaterial;
    try {
      scene.background = null; scene.fog = null; scene.overrideMaterial = M.g;
      renderer.setClearColor(0x8080ff, 1);
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
    } finally {
      scene.background = bg; scene.fog = fg; scene.overrideMaterial = om; renderer.setClearColor(oc, oa);
      hid.forEach(function (o) { o.visible = true; });
      hooks.forEach(function (h) { h[0].onBeforeRender = h[1]; });
    }
    return rt;
  }

  function sunUV() {
    var L = F.sunLight;
    if (!L || !L.parent) { L = null; scene.traverse(function (o) { if (!L && o.isDirectionalLight) L = o; }); F.sunLight = L; }
    if (!L) return null;
    var tgt = L.target ? L.target.position : new THREE.Vector3();
    var d = L.position.clone().sub(tgt).normalize(), cd = new THREE.Vector3();
    camera.getWorldDirection(cd);
    if (d.dot(cd) <= 0.05) return null;
    var p = camera.position.clone().add(d.multiplyScalar(800)); p.project(camera);
    return new THREE.Vector2(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
  }

  /* ---------------- the pipeline around the old film render ---------------- */
  function run(film) {
    var cfg = F.cfg;
    if (!cfg || F.off || app._flat || app._speed === 'fast') { film(); return; }   /* 'Fast' render speed = no extra effects */
    var cv = renderer.domElement, W = cv.width, H = cv.height, t = F.curT;
    var ov = scene.children.filter(function (c) { return c.userData && c.userData.overlay && c.visible; });
    ov.forEach(function (c) { c.visible = false; });
    try {
      film();
      var M = mats(); upload();
      var needG = cfg.ssao > 0 || cfg.motionBlur > 0 || cfg.rays > 0 || cfg.flare > 0;
      var gw = Math.max(8, Math.round(W * cfg.res)), gh = Math.max(8, Math.round(H * cfg.res)), g = null, ao = null;
      if (needG) g = gPass(gw, gh, t);
      if (cfg.ssao > 0 && g) {
        ao = rtGet('ao', gw, gh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
        var a = M.ao.uniforms; a.tG.value = g.texture; a.uFar.value = F.far; a.uRad.value = cfg.ssaoRadius; a.uP.value = camera.projectionMatrix.elements[5] * 0.5; a.uAsp.value = W / H;
        quad(M.ao, ao);
      }
      var c = M.c.uniforms, sun = (cfg.rays > 0 || cfg.flare > 0) ? sunUV() : null;
      c.tImg.value = F.img; c.tG.value = g ? g.texture : F.img; c.tAO.value = ao ? ao.texture : F.img;
      c.uRes.value.set(W, H); c.uFar.value = F.far || 100; c.uAsp.value = W / H;
      c.uMB.value = cfg.motionBlur > 0 && F.valid ? cfg.motionBlur : 0; c.uAO.value = ao ? Math.min(1, cfg.ssao) : 0;
      c.uRays.value = sun ? cfg.rays : 0; c.uFlare.value = sun ? cfg.flare : 0; c.uSunOn.value = sun ? 1 : 0;
      if (sun) c.uSun.value.copy(sun);
      c.uChroma.value = cfg.chroma; c.uSharp.value = cfg.sharpen; c.uRayCol.value.set(cfg.rayColor);
      var np = F.passes.length, A = null, B = null, i, cur, other, pm;
      if (np) { A = rtGet('pa', W, H, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat }); B = rtGet('pb', W, H, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat }); }
      quad(M.c, np ? A : null);
      cur = A; other = B;
      for (i = 0; i < np; i++) {
        pm = F.passes[i].mat; pm.uniforms.tDiffuse.value = cur.texture; pm.uniforms.uTime.value = t; pm.uniforms.uRes.value.set(W, H);
        quad(pm, i === np - 1 ? null : other);
        var sw = cur; cur = other; other = sw;
      }
      renderer.setRenderTarget(null);
    } catch (e) {
      F.off = true; try { console.log('Modo fx error', e); } catch (e2) { }
      renderer.setRenderTarget(null);
    }
    if (!F.off && !F.checked) { F.checked = true; if (shaderFailed()) { F.off = true; try { console.log('Modo fx: shader not supported, fx off'); } catch (e3) { } } }
    if (F.off) {
      renderer.autoClear = true; renderer.setRenderTarget(null);
      ov.forEach(function (c) { c.visible = true; });
      film();
      return;
    }
    renderer.autoClear = false;
    ov.forEach(function (c) { c.visible = true; renderer.render(c, camera); });
    renderer.autoClear = true;
  }

  var prevRender = app._render;
  app._render = function (film) {
    var f2 = function () { run(film); };
    if (prevRender) prevRender(f2); else f2();
  };
});
