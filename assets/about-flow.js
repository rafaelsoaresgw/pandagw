/* Chocolate escorrendo sobre os brownies (seção "About Us").
   Camada WebGL por cima da imagem estática:
   1) onda de fluxo descendo pela superfície brilhante do chocolate + brilho que varre as lâminas;
   2) gotas que crescem na ponta das escorridas, soltam e caem.
   Só roda quando a seção está visível e é desligado com prefers-reduced-motion.
   As texturas ficam em about-flow-data.js (data URI), então funciona também abrindo o index.html direto. */
(() => {
  const section = document.querySelector('.about');
  const canvas = section && section.querySelector('.about-flow');
  if (!canvas) return;
  const reduce = window.matchMedia('(prefers-reduced-motion:reduce)');
  if (reduce.matches) return;

  // Gotas (px da região recortada): x, y da ponta, raio, fase | distância da queda, período (s)
  const DRIPS = [
    [142, 211, 5.6, 0.10, 58, 7.3],   // lóbulo esquerdo da lâmina de cima
    [245, 342, 4.4, 0.55, 36, 8.1],   // ponta da cortina esquerda
    [292, 464, 7.0, 0.30, 62, 6.4],   // gota central
    [232, 562, 5.8, 0.78, 14, 7.7]    // gota de baixo (cai na pedra)
  ];
  const N = DRIPS.length;

  const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
uniform sampler2D uTex,uMask;
uniform float uT;
uniform vec2 uSize;
uniform vec4 uD[${N}];
uniform vec2 uE[${N}];
varying vec2 v;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
const vec3 LD=vec3(-.45,-.55,.70);

vec3 shade(vec3 base,vec3 n){
  vec3 L=normalize(LD);
  float diff=max(dot(n,L),0.);
  vec3 R=reflect(-L,n);
  float spec=pow(max(R.z,0.),26.);
  float rim=mix(.62,1.,n.z);
  return base*(.50+.80*diff)*rim+vec3(1.,.78,.60)*spec*.65;
}
// elipse sombreada: devolve rgb + alpha
vec4 blob(vec2 p,vec2 c,vec2 r,vec3 base){
  vec2 q=(p-c)/r; float rr=dot(q,q);
  if(rr>1.) return vec4(0.);
  float nz=sqrt(1.-rr);
  float a=smoothstep(1.,.80,sqrt(rr));
  return vec4(shade(base,vec3(q,nz)),a);
}
// fio vertical entre y0 e y1, largura w0->w1
vec4 thread(vec2 p,float x,float y0,float y1,float w0,float w1,vec3 base,vec3 top){
  if(p.y<y0||p.y>y1) return vec4(0.);
  float s=(p.y-y0)/max(y1-y0,.001);
  float w=mix(w0*2.1,w1,pow(s,.55));
  float q=(p.x-x)/w; if(abs(q)>1.) return vec4(0.);
  float nz=sqrt(1.-q*q);
  float a=smoothstep(1.,.70,abs(q))*smoothstep(0.,.30,s);
  vec3 b=mix(top,base,smoothstep(0.,.7,s));
  return vec4(shade(b,vec3(q,0.,nz)),a);
}
void over(inout vec4 acc,vec4 s){ acc.rgb=mix(acc.rgb,s.rgb,s.a); acc.a=max(acc.a,s.a); }

void main(){
  vec2 p=v*uSize;
  float m=texture2D(uMask,v).r;

  // 1) fluxo: ondas descendo, mais fortes onde a máscara é cheia
  float ph=p.x*.045+sin(p.x*.013+1.7)*2.2;
  float w1=sin(p.y*.075-uT*1.15+ph);
  float w2=sin(p.y*.031-uT*.62+p.x*.02+2.0);
  vec2 d=vec2(.6*sin(p.y*.05-uT*.9+p.x*.03),1.7*w1+1.3*w2)*m;
  vec4 c=texture2D(uTex,(p+d)/uSize);
  vec3 col=c.rgb;
  float L=lum(col);
  float hl=smoothstep(.36,.8,L);

  // brilho varrendo as lâminas (diagonal, ~9s) + cintilar suave junto das ondas
  float q=(p.y+p.x*.25)/(uSize.y+uSize.x*.25);
  float bc=-.25+1.5*fract(uT*.11);
  float band=exp(-pow((q-bc)/.085,2.));
  col+=hl*band*.30*vec3(1.,.78,.60)*m;
  col+=hl*(.07*w2+.04*w1)*m;
  col=max(col,0.);

  vec4 acc=vec4(col,m*c.a);

  // 2) gotas
  for(int i=0;i<${N};i++){
    vec4 D=uD[i]; vec2 E=uE[i];
    vec2 tip=D.xy; float r0=D.z;
    float u=fract(uT/E.y+D.w);
    if(abs(p.x-tip.x)>r0*3.+4.||p.y<tip.y-8.||p.y>tip.y+E.x+r0*5.+30.) continue;
    vec3 tipC=min(texture2D(uTex,(tip+vec2(0.,-3.))/uSize).rgb,vec3(.62,.27,.13));
    vec3 base=vec3(.50,.20,.085);
    float grow=smoothstep(0.,.62,u);
    float ext=grow*grow*(13.+r0*1.6);
    float hang=1.-smoothstep(.66,.78,u);
    float rb=r0*(.72+.50*grow)*hang;
    vec2 bc2=vec2(tip.x,tip.y+ext);
    // fio (pescoço) que afina até soltar
    float neck=r0*(.80-.45*smoothstep(.40,.66,u))*hang;
    if(hang>.001){
      over(acc,thread(p,tip.x,tip.y-4.,bc2.y,neck,max(neck*.55,.5),base,tipC));
      over(acc,blob(p,bc2+vec2(0.,rb*.15),vec2(rb,rb*1.28),base));
    }
    // gota caindo
    float tf=clamp((u-.66)/.34,0.,1.);
    if(u>.66){
      float y0=tip.y+(13.+r0*1.6)+r0*.9;
      float yc=y0+E.x*tf*tf;
      float rd=r0*.92*(1.-.20*tf);
      float st=1.+1.1*tf;
      float fade=1.-smoothstep(.62,1.,tf);
      vec4 s=blob(p,vec2(tip.x,yc),vec2(rd*(1.-.08*tf),rd*st),base);
      s.a*=fade;
      over(acc,s);
    }
  }
  gl_FragColor=vec4(acc.rgb*acc.a,acc.a);
}`;

  let gl, prog, uT, raf = 0, running = false, ready = false, t0 = 0, last = 0;

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function tex(img, unit) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    return t;
  }
  const loadImg = src => new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = src; });

  function resize() {
    if (!gl) return;
    const A = window.ABOUT_FLOW_ASSETS;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const k = Math.min(2, Math.max(1, (canvas.clientWidth * dpr) / A.region[2]));
    const w = Math.round(A.region[2] * k), h = Math.round(A.region[3] * k);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (now - last < 1000 / 50) return;   // limita a ~50 fps
    last = now;
    gl.uniform1f(uT, (now - t0) / 1000 + 3.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function play() { if (!ready || running || reduce.matches) return; running = true; raf = requestAnimationFrame(frame); }
  function pause() { running = false; cancelAnimationFrame(raf); }

  async function init() {
    const A = window.ABOUT_FLOW_ASSETS;
    if (!A) return;
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const [imgT, imgM] = await Promise.all([loadImg(A.tex), loadImg(A.mask)]);
      tex(imgT, 0); tex(imgM, 1);
      gl.uniform1i(gl.getUniformLocation(prog, 'uTex'), 0);
      gl.uniform1i(gl.getUniformLocation(prog, 'uMask'), 1);
      gl.uniform2f(gl.getUniformLocation(prog, 'uSize'), A.region[2], A.region[3]);
      gl.uniform4fv(gl.getUniformLocation(prog, 'uD'), new Float32Array(DRIPS.flatMap(d => d.slice(0, 4))));
      gl.uniform2fv(gl.getUniformLocation(prog, 'uE'), new Float32Array(DRIPS.flatMap(d => d.slice(4, 6))));
      uT = gl.getUniformLocation(prog, 'uT');
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'a');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.clearColor(0, 0, 0, 0);
      t0 = performance.now();
      resize();
      ready = true;
      canvas.classList.add('on');
      if (visible) play();
    } catch (e) { canvas.style.display = 'none'; console.warn('about-flow:', e); }
  }

  // Carrega o JS pesado (texturas) só quando a seção chega perto da tela; pausa fora dela
  let visible = false, loading = false;
  function loadData() {
    if (loading) return; loading = true;
    const s = document.createElement('script');
    s.src = 'assets/about-flow-data.js';
    s.onload = init;
    document.head.appendChild(s);
  }
  new IntersectionObserver(es => {
    visible = es[0].isIntersecting;
    if (visible) { loadData(); play(); } else pause();
  }, { rootMargin: '200px 0px' }).observe(section);

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : (visible && play()));
  const onReduce = () => reduce.matches ? (pause(), canvas.classList.remove('on')) : (ready && (canvas.classList.add('on'), visible && play()));
  reduce.addEventListener ? reduce.addEventListener('change', onReduce) : reduce.addListener(onReduce);
})();
