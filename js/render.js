'use strict';
// 외부 라이브러리 없이 WebGL2만 쓰는 작은 3D 렌더러.
// 모든 물체는 다섯 가지 기본 모양(둥근 상자, 원기둥, 공, 고리, 각진 상자)의 인스턴스다.
const BOX = 0, CYL = 1, SPH = 2, TOR = 3, CUBE = 4;
const L_SOLID = 0, L_GLASS = 1, L_VIEW = 2, L_VGLASS = 3;
// 무늬 번호
const PAT = { none: 0, wood: 1, check: 2, note: 3, stripe: 4, dots: 5, mat: 6, cookie: 7, card: 8, water: 9, tile: 10, waffle: 11, wall: 12, fuzz: 13, ruler: 14 };

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aC; layout(location=1) in vec3 aN;
layout(location=2) in vec4 i0; layout(location=3) in vec4 i1; layout(location=4) in vec4 i2;
layout(location=5) in vec4 iS; layout(location=6) in vec4 iCol; layout(location=7) in vec4 iP;
uniform mat4 uVP; uniform int uKind;
out vec3 vW; out vec3 vN; out vec3 vL; out vec3 vLN; out vec4 vCol; out vec4 vP;
void main(){
  vec3 h=iS.xyz; float r=iS.w;
  if(uKind==0) r=min(r,min(h.x,min(h.y,h.z)));
  if(uKind==2) r=0.;
  vec3 p=aC*(h-r)+aN*r;
  vec3 n=uKind==2?normalize(aN/max(h,vec3(1e-4))):aN;
  float t=iP.y;
  if(t!=1.){
    float k=mix(1.,t,clamp(p.y/max(h.y,1e-4)*.5+.5,0.,1.));
    p.xz*=k; n=normalize(vec3(n.x,n.y+(1.-t)*h.x/(2.*h.y)*length(n.xz),n.z));
  }
  vL=p; vLN=n;
  vec4 q=vec4(p,1.);
  vW=vec3(dot(i0,q),dot(i1,q),dot(i2,q));
  vN=vec3(dot(i0.xyz,n),dot(i1.xyz,n),dot(i2.xyz,n));
  vCol=iCol; vP=iP;
  gl_Position=uVP*vec4(vW,1.);
}`;

const FRAG = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec3 vL; in vec3 vLN; in vec4 vCol; in vec4 vP;
uniform vec3 uEye,uSunDir,uSun,uSky,uGround,uFog; uniform vec2 uFogR; uniform float uTime;
uniform mat4 uLVP; uniform sampler2DShadow uShadow;
out vec4 o;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float ln(float v,float w){float d=abs(fract(v-.5)-.5);float a=fwidth(v);return 1.-smoothstep(w,w+a*1.5,d);}
vec3 pattern(vec3 c){
  int id=int(vP.x+.5); if(id==0) return c;
  vec3 a=abs(vLN); vec2 u=(a.y>a.x&&a.y>a.z)?vL.xz:(a.x>a.z?vL.zy:vL.xy); vec2 e0=abs(u); u*=vP.w;
  bool bk=id>=20; if(bk) id-=20; // 20을 더한 번호는 한 칸짜리 블록: 가장자리를 살짝 어둡게
  if(id==1){ float r=floor(u.y/3.); float g=ns(vec2(u.x*.5+r*17.,u.y*6.))*.6+ns(vec2(u.x*2.,u.y*22.))*.4;
    c*=.86+.18*g+.1*h21(vec2(r,3.)); c*=1.-.28*ln(u.y/3.,.012); }
  else if(id==2){ float k=mod(floor(u.x)+floor(u.y),2.); c=mix(c,mix(c,vec3(.96,.88,.75),.86),k); }
  else if(id==3){ c=mix(c,vec3(.45,.62,.85),.55*ln(u.y,.03)); c=mix(c,vec3(.9,.35,.35),.6*(1.-smoothstep(.04,.08,abs(u.x+2.2)))); }
  else if(id==4){ c=mix(c,vec3(1.,.96,.88),step(.5,fract(u.x))); }
  else if(id==5){ vec2 f=fract(u)-.5; c=mix(c,vec3(1.,.97,.9),1.-smoothstep(.2,.24,length(f))); }
  else if(id==6){ c=mix(c,vec3(1.),.22*max(ln(u.x,.015),ln(u.y,.015))); c=mix(c,vec3(1.),.25*max(ln(u.x/5.,.006),ln(u.y/5.,.006))); }
  else if(id==7){ float n=ns(u*2.); c*=.9+.2*n; vec2 g=floor(u*1.6),f=fract(u*1.6)-.5; vec2 j=(vec2(h21(g),h21(g+7.))-.5)*.5;
    c=mix(c,vec3(.24,.13,.08),(1.-smoothstep(.16,.2,length(f-j)))*step(.35,h21(g+3.))); }
  else if(id==8){ c*=.95+.07*sin(u.x*26.)+.05*ns(u*5.); }
  else if(id==9){ float w=sin(vW.x*1.7+uTime*1.3)+sin(vW.z*2.1-uTime*1.1)+sin((vW.x+vW.z)*1.2+uTime*.8);
    c=mix(c,vec3(.92,1.,1.),smoothstep(1.7,2.3,w)*.7); }
  else if(id==10){ c*=.96+.06*h21(floor(u)); c=mix(c,c*.72,max(ln(u.x,.025),ln(u.y,.025))); }
  else if(id==11){ vec2 f=abs(fract(u)-.5); c*=mix(.74,1.,smoothstep(.3,.38,max(f.x,f.y))); }
  else if(id==12){ c=mix(c,c*1.09,step(.5,fract(u.x*.12))); vec2 f=fract(u*.12+vec2(.25,0.))-.5; c=mix(c,vec3(1.),.35*(1.-smoothstep(.07,.09,length(f)))); }
  else if(id==13){ c*=.84+.3*ns(u*9.); }
  else if(id==14){ float t=ln(u.x,.06)*step(.1,u.y); float t5=ln(u.x/5.,.018)*step(-.35,u.y); c=mix(c,vec3(.2,.16,.14),max(t,t5)*.8); }
  else if(id==15){ vec2 q=u*vec2(2.,4.); q.x+=.5*mod(floor(q.y),2.); c*=.9+.18*h21(floor(q)+3.); c=mix(c,vec3(.95,.89,.82),max(ln(q.x,.035),ln(q.y,.07))); }
  else if(id==16){ vec3 g=c*(.9+.2*ns(u*7.)); if(a.y<.5) g=mix(vec3(.71,.52,.36)*(.88+.22*ns(u*8.)),g,step(.2+.05*sin(u.x*31.),u.y)); else if(vLN.y<0.) g=vec3(.71,.52,.36); c=g; }
  else if(id==17){ c*=.84+.2*ns(u*3.)+.12*ns(u*10.); }
  else if(id==18){ c=.64+.36*cos(6.2832*(vW.x+vW.y+vW.z)*.09-uTime*.9+vec3(0.,2.1,4.2)); }
  if(bk) c*=1.-.2*smoothstep(.44,.5,max(e0.x,e0.y));
  return c;
}
void main(){
  vec3 n=normalize(vN),v=normalize(uEye-vW); if(dot(n,v)<0.&&vP.z<.99) n=-n;
  vec3 base=pow(pattern(vCol.rgb),vec3(2.2));
  float nl=dot(n,uSunDir),sh=1.;
  vec4 l=uLVP*vec4(vW+n*.05,1.); vec3 q=l.xyz*.5+.5;
  if(nl>0.&&q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&q.z<1.){
    float t=1./2048.; sh=0.; q.z-=.0009;
    for(int i=0;i<5;i++){ vec2 d=i==0?vec2(0.):vec2(i<3?float(i*2-3):0.,i>2?float(i*2-7):0.); sh+=texture(uShadow,vec3(q.xy+d*t*1.3,q.z)); }
    sh*=.2;
  }
  vec3 amb=mix(uGround,uSky,n.y*.5+.5);
  vec3 c=base*(amb+uSun*smoothstep(-.02,.75,nl)*sh);
  vec3 hv=normalize(uSunDir+v);
  c+=uSun*.16*pow(max(dot(n,hv),0.),42.)*sh;
  c+=uSky*.13*pow(1.-max(dot(n,v),0.),3.);
  c=mix(c,base*1.55,vCol.a);
  float d=length(uEye-vW); c=mix(c,uFog,smoothstep(uFogR.x,uFogR.y,d)*.9);
  c=c/(1.+c*.16);
  o=vec4(pow(c,vec3(1./2.2)),vP.z);
}`;

const SKYV = `#version 300 es
out vec2 p; void main(){p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(p,.99999,1.);}`;
const SKYF = `#version 300 es
precision highp float; in vec2 p; uniform vec3 uTop,uHor; uniform float uPitch; out vec4 o;
void main(){float t=clamp(p.y*.35+uPitch*.9+.3,0.,1.);o=vec4(pow(mix(uHor,uTop,t),vec3(1./2.2)),1.);}`;

const STRIDE = 24;

function buildMeshes() {
  const out = [];
  const finish = (C, N, I) => {
    // 삼각형이 모두 바깥을 보도록 맞춘다
    const P = (i) => [0, 1, 2].map((k) => C[i * 3 + k] * 0.7 + N[i * 3 + k] * 0.3);
    for (let t = 0; t < I.length; t += 3) {
      const a = P(I[t]), b = P(I[t + 1]), c = P(I[t + 2]);
      const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
      const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      let d = 0;
      for (let k = 0; k < 3; k++) d += cr[k] * (N[I[t] * 3 + k] + N[I[t + 1] * 3 + k] + N[I[t + 2] * 3 + k]);
      if (d < 0) { const s = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = s; }
    }
    const v = new Float32Array(C.length * 2);
    for (let i = 0; i < C.length / 3; i++) { v.set(C.slice(i * 3, i * 3 + 3), i * 6); v.set(N.slice(i * 3, i * 3 + 3), i * 6 + 3); }
    out.push({ v, i: new Uint16Array(I) });
  };
  { // 둥근 상자
    const C = [], N = [], I = [], s = 2, m = 2 * s + 2;
    const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]];
    for (const [n0, U, V] of F) for (const sg of [1, -1]) {
      const base = C.length / 3;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        const T = (k) => (k <= s ? -(1 - k / s) : (k - s - 1) / s), S = (k) => (k <= s ? -1 : 1);
        const n = [0, 1, 2].map((k) => n0[k] * sg + U[k] * T(i) + V[k] * T(j)), l = Math.hypot(...n);
        for (let k = 0; k < 3; k++) { C.push(n0[k] * sg + U[k] * S(i) + V[k] * S(j)); N.push(n[k] / l); }
      }
      for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) {
        const a = base + j * m + i; I.push(a, a + 1, a + m + 1, a, a + m + 1, a + m);
      }
    }
    finish(C, N, I);
  }
  const revolve = (rings, seg) => {
    const C = [], N = [], I = [];
    for (const [cr, cy, nr, ny] of rings) for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
      C.push(cr * c, cy, cr * s); N.push(nr * c, ny, nr * s);
    }
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + seg + 1; I.push(a, a + 1, b + 1, a, b + 1, b);
    }
    finish(C, N, I);
  };
  const q = Math.SQRT1_2;
  revolve([[0, -1, 0, -1], [1, -1, 0, -1], [1, -1, q, -q], [1, -1, 1, 0], [1, 1, 1, 0], [1, 1, q, q], [1, 1, 0, 1], [0, 1, 0, 1]], 26);
  const sr = [];
  for (let j = 0; j <= 14; j++) { const a = (j / 14 - 0.5) * Math.PI; sr.push([Math.cos(a), Math.sin(a), Math.cos(a), Math.sin(a)]); }
  revolve(sr, 20);
  const tr = [];
  for (let j = 0; j <= 12; j++) { const a = (j / 12) * TAU; tr.push([1, 0, Math.cos(a), Math.sin(a)]); }
  revolve(tr, 28);
  { // 각진 상자: 삼각형이 12개뿐이라 블록과 반짝이처럼 아주 많이 그리는 것에 쓴다
    const C = [], N = [], I = [];
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const b = C.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], n = [0, 0, 0]; p[k] = n[k] = s; p[(k + 1) % 3] = u; p[(k + 2) % 3] = v; C.push(...p); N.push(...n); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    finish(C, N, I);
  }
  return out;
}

const R = {
  gl: null, canvas: null, meshes: [], dyn: [], stat: [], scale: 1, tris: 0,

  init(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' });
    if (!gl) return false;
    this.gl = gl; this.canvas = canvas;
    const prog = (vs, fs) => {
      const p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('셰이더 오류: ' + gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('셰이더 연결 오류: ' + gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
      return { p, u };
    };
    this.main = prog(VERT, FRAG);
    this.depth = prog(VERT, '#version 300 es\nprecision mediump float; out vec4 o; void main(){o=vec4(1.);}');
    this.sky = prog(SKYV, SKYF);
    this.emptyVao = gl.createVertexArray();
    this.meshes = buildMeshes().map((m) => {
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
      return { vb, ib, n: m.i.length };
    });
    for (let l = 0; l < 4; l++) this.dyn.push(this.meshes.map((m, k) => this.batch(k, 128)));
    this.blk = [this.batch(CUBE, 256), this.batch(CUBE, 64)]; // 쌓은 블록: 불투명, 투명
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shTex = tex;
    this.shFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    return true;
  },

  batch(mesh, cap) {
    const gl = this.gl, m = this.meshes[mesh];
    const b = { mesh, cap, n: 0, data: new Float32Array(cap * STRIDE), vbo: gl.createBuffer(), vao: gl.createVertexArray(), size: 0 };
    gl.bindVertexArray(b.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
    for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16); gl.vertexAttribDivisor(2 + i, 1); }
    gl.bindVertexArray(null);
    return b;
  },

  put(b, m, w, h, d, bev, c, emis, pat, taper, alpha, ps) {
    if (b.n >= b.cap) { b.cap *= 2; const nd = new Float32Array(b.cap * STRIDE); nd.set(b.data); b.data = nd; }
    const D = b.data, o = b.n++ * STRIDE;
    for (let i = 0; i < 12; i++) D[o + i] = m[i];
    D[o + 12] = w * 0.5; D[o + 13] = h * 0.5; D[o + 14] = d * 0.5; D[o + 15] = bev;
    D[o + 16] = c[0]; D[o + 17] = c[1]; D[o + 18] = c[2]; D[o + 19] = emis;
    D[o + 20] = pat; D[o + 21] = taper; D[o + 22] = alpha; D[o + 23] = ps;
  },
  push(layer, mesh, m, w, h, d, bev, c, emis = 0, pat = 0, taper = 1, alpha = 1, ps = 1) {
    this.put(this.dyn[layer][mesh], m, w, h, d, bev, c, emis, pat, taper, alpha, ps);
  },

  upload(b) {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
    const bytes = b.cap * STRIDE * 4;
    if (b.size !== bytes) { gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW); b.size = bytes; }
    if (b.n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, b.n * STRIDE);
  },

  // vis: 맵의 고정된 물체 목록. 그림자를 만드는 것과 배경을 나눈다.
  setStatic(vis) {
    const gl = this.gl;
    for (const g of this.stat) for (const b of g) { gl.deleteBuffer(b.vbo); gl.deleteVertexArray(b.vao); }
    this.stat = [0, 1, 2].map(() => this.meshes.map((m, k) => this.batch(k, 64)));
    for (const v of vis) this.put(this.stat[v.a < 1 ? 2 : v.bg ? 1 : 0][v.mesh], v.m, v.w, v.h, v.d, v.b, hex(v.c), v.e, v.p, v.t, v.a, v.ps);
    for (const g of this.stat) for (const b of g) this.upload(b); for (const b of this.blk) b.n = 0;
  },
  // 쌓은 블록을 다시 올린다. 사방이 막혀 안 보이는 블록은 건너뛴다.
  setBlocks(w) {
    const D = w.data, [S, G] = this.blk, m = Aff.id(), solid = BLOCKS.map((b) => !!b && !b.a), Y = BN * BN; S.n = G.n = 0;
    for (let i = 0; i < D.length; i++) {
      const id = D[i]; if (!id) continue; const x = i % BN, z = ((i / BN) | 0) % BN, y = (i / Y) | 0;
      if (x && x < BN - 1 && z && z < BN - 1 && y < BH - 1 && solid[D[i - 1]] && solid[D[i + 1]] && solid[D[i - BN]] && solid[D[i + BN]] && solid[D[i + Y]] && (!y || solid[D[i - Y]])) continue;
      const b = BLOCKS[id]; m[3] = x - BN / 2 + 0.5; m[7] = y + 0.5; m[11] = z - BN / 2 + 0.5; this.put(b.a ? G : S, m, 1, 1, 1, 0, hex(b.c), b.e || 0, 20 + (b.p || 0), 1, b.a || 1, b.ps || 1);
    }
    this.upload(S); this.upload(G);
  },

  draw(prog, group) {
    const gl = this.gl;
    for (const b of group) {
      if (!b.n) continue;
      gl.uniform1i(prog.u.uKind, b.mesh);
      gl.bindVertexArray(b.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.meshes[b.mesh].n, gl.UNSIGNED_SHORT, 0, b.n);
      this.tris += (this.meshes[b.mesh].n / 3) * b.n;
    }
  },

  resize() {
    const c = this.canvas, d = Math.min(window.devicePixelRatio || 1, 2) * this.scale;
    const w = Math.max(2, Math.round(c.clientWidth * d)), h = Math.max(2, Math.round(c.clientHeight * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  },

  // cam: {x,y,z,yaw,pitch,roll,fov}
  render(cam, env, time, opt = {}) {
    const gl = this.gl, W = opt.w || this.canvas.width, H = opt.h || this.canvas.height;
    this.tris = 0;
    const ca = Aff.trs(Aff.id(), cam.x, cam.y, cam.z, cam.pitch, cam.yaw, cam.roll || 0);
    const view = Mat4.view(ca), proj = Mat4.persp(cam.fov, W / H, 0.05, 420);
    this.vp = Mat4.mul(proj, view);
    const vpView = Mat4.mul(Mat4.persp(opt.viewFov || 58 * DEG, W / H, 0.01, 10), view);
    for (const g of this.dyn) for (const b of g) this.upload(b);

    // 태양에서 본 그림자
    const sd = env.sunDir, sl = hyp(...sd), S = sd.map((v) => v / sl), ex = env.extent;
    const sa = Aff.trs(Aff.id(), S[0] * 60, S[1] * 60, S[2] * 60, -Math.asin(S[1]), Math.atan2(S[0], S[2]), 0);
    const lvp = Mat4.mul(Mat4.ortho(ex, ex, 1, 130), Mat4.view(sa));
    gl.disable(gl.BLEND); gl.depthMask(true);
    if (!opt.icon) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.depth.p); gl.uniformMatrix4fv(this.depth.u.uVP, false, lvp);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      if (this.stat[0]) this.draw(this.depth, this.stat[0]); this.draw(this.depth, [this.blk[0]]);
      this.draw(this.depth, this.dyn[L_SOLID]);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const lin = (h) => hex(h).map((v) => Math.pow(v, 2.2));
    if (!opt.icon) {
      gl.useProgram(this.sky.p); gl.uniform3fv(this.sky.u.uTop, lin(env.skyTop)); gl.uniform3fv(this.sky.u.uHor, lin(env.fog));
      gl.uniform1f(this.sky.u.uPitch, cam.pitch); gl.bindVertexArray(this.emptyVao); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    }
    const p = this.main; gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, this.vp); gl.uniformMatrix4fv(p.u.uLVP, false, opt.icon ? new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 9, 9, 1]) : lvp);
    gl.uniform3f(p.u.uEye, cam.x, cam.y, cam.z); gl.uniform3fv(p.u.uSunDir, S);
    const mulv = (h, k) => lin(h).map((v) => v * k);
    gl.uniform3fv(p.u.uSun, mulv(env.sun, env.sunK)); gl.uniform3fv(p.u.uSky, mulv(env.amb, env.ambK)); gl.uniform3fv(p.u.uGround, mulv(env.ground, env.ambK * 0.75));
    gl.uniform3fv(p.u.uFog, lin(env.fog)); gl.uniform2f(p.u.uFogR, env.fogR[0], env.fogR[1]); gl.uniform1f(p.u.uTime, time);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.uniform1i(p.u.uShadow, 0);
    if (!opt.icon && this.stat[0]) { this.draw(p, this.stat[0]); this.draw(p, this.stat[1]); this.draw(p, [this.blk[0]]); }
    this.draw(p, this.dyn[L_SOLID]);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (!opt.icon && this.stat[2]) { this.draw(p, this.stat[2]); this.draw(p, [this.blk[1]]); }
    this.draw(p, this.dyn[L_GLASS]);
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (this.dyn[L_VIEW].some((b) => b.n)) {
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(p.u.uVP, false, vpView); this.draw(p, this.dyn[L_VIEW]);
      gl.enable(gl.BLEND); gl.depthMask(false); this.draw(p, this.dyn[L_VGLASS]); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    for (const g of this.dyn) for (const b of g) b.n = 0;
  },

  // 3D 위치를 화면 좌표로
  project(x, y, z, W, H) {
    const m = this.vp; if (!m) return null;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 0.1) return null;
    return { x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H, w };
  },
};
