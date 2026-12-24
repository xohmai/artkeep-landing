// 坐标、斥力范围和尾迹间距均以 CSS 像素计，像素比只影响光栅化。
const PADDING = 72;
const TRAIL_LENGTH = 28;
const STEP = 8;
const DECAY_MS = 215;

const vertex = `
  attribute vec2 position;
  attribute vec3 grain; // seed, glyph coverage, accent
  uniform vec2 viewport;
  uniform float pixelRatio, pitch;
  uniform vec3 ink, copper;
  uniform vec3 trail[${TRAIL_LENGTH}];
  uniform int count;
  varying mediump vec4 tint;

  void main() {
    const float sigma = 30.0;
    vec2 flow = vec2(0.0);
    float weight = 0.0, force = 0.0;
    for (int i = 0; i < ${TRAIL_LENGTH}; i++) {
      if (i >= count) break;
      vec2 d = position - trail[i].xy;
      float r2 = dot(d, d);
      float f = trail[i].z * exp(-r2 / (2.0 * sigma * sigma));
      flow += d * inversesqrt(r2 + 4.0) * f * f;
      weight += f * f;
      force = max(force, f);
    }
    // Blend directions, but keep peak strength independent of event frequency.
    vec2 radial = flow / max(weight, 0.00001);
    vec2 tangent = vec2(-radial.y, radial.x);
    float seed = grain.x;
    float spin = 0.16 + 0.49 * force + 0.48 * fract(53.0 * seed);
    vec2 offset = (radial + spin * tangent) * (12.0 + 32.0 * seed);
    vec2 clip = (position + offset * force) / viewport * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
    gl_PointSize = pixelRatio * (pitch * (1.84 + 0.26 * seed) + force * (0.42 + 1.1 * fract(37.0 * seed)));

    vec3 base = mix(ink, copper, grain.z);
    vec3 spark = mix(copper, vec3(1.0, 0.96, 0.86), smoothstep(0.31, 0.79, seed));
    vec3 color = mix(base, spark, min(1.0, 1.55 * force)) + vec3(0.29, 0.16, 0.06) * force;
    tint = vec4(color, grain.y);
  }`;

const fragment = `
  precision mediump float;
  varying mediump vec4 tint;
  void main() {
    float radius = length(gl_PointCoord - 0.5);
    float alpha = tint.a * (1.0 - smoothstep(0.28, 0.5, radius));
    gl_FragColor = vec4(tint.rgb * alpha, alpha);
  }`;

function makeProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return program;
}

// 从实际文字的行框取字形原点，避免在脚本里重复维护断行、字距和手机居中规则。
function sampleGlyphs(heading, bounds) {
  const style = getComputedStyle(heading);
  // 每个 em 采样 96 个像素，手机与桌面保持接近的粒子数量。
  const scale = 96 / parseFloat(style.fontSize);
  const mask = document.createElement("canvas");
  mask.width = Math.ceil(bounds.width * scale);
  mask.height = Math.ceil(bounds.height * scale);
  const ctx = mask.getContext("2d");
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const ascent = ctx.measureText("M").fontBoundingBoxAscent ?? parseFloat(style.fontSize) * 0.9;
  const range = document.createRange();
  const nodes = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    ctx.fillStyle = node.parentElement === heading ? "#fff" : "#f00";
    for (let i = 0; i < node.length; i++) {
      if (!node.data[i].trim()) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const box = range.getBoundingClientRect();
      ctx.fillText(node.data[i], box.left - bounds.left, box.top - bounds.top + ascent);
    }
  }
  const { data } = ctx.getImageData(0, 0, mask.width, mask.height);
  const points = [];
  let random = 991;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 10) continue;
    const x = (i / 4) % mask.width;
    const y = Math.floor(i / 4 / mask.width);
    // 固定种子，切换颜色或恢复上下文时粒子不会闪烁。
    random ^= random << 13;
    random ^= random >>> 17;
    random ^= random << 5;
    const seed = (random >>> 0) / 4294967296;
    points.push(PADDING + (x + 0.5) / scale, PADDING + (y + 0.5) / scale, seed, data[i + 3] / 255, data[i + 1] ? 0 : 1);
  }
  return { vertices: new Float32Array(points), pitch: 1 / scale };
}

function start(heading) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.left = canvas.style.top = `-${PADDING}px`;
  const gl = canvas.getContext("webgl", { antialias: false, depth: false, alpha: true });
  if (!gl) return;
  const path = [];
  const trail = new Float32Array(TRAIL_LENGTH * 3);
  let uniforms,
    pointCount = 0,
    frame = 0;

  function draw() {
    frame = 0;
    const now = performance.now();
    while (path.length && now - path[0].time > 7 * DECAY_MS) path.shift();
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      trail[i * 3] = p.x;
      trail[i * 3 + 1] = p.y;
      // 快速划动填满队列时，平滑淡出即将被挤掉的采样点。
      const fade = Math.min(1, (TRAIL_LENGTH - path.length + i + 1) / 5);
      trail[i * 3 + 2] = fade * Math.exp((p.time - now) / DECAY_MS);
    }
    gl.uniform1i(uniforms.count, path.length);
    if (path.length) gl.uniform3fv(uniforms.trail, trail);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, pointCount);
    if (path.length) frame = requestAnimationFrame(draw);
  }

  function redraw() {
    if (pointCount && !frame) frame = requestAnimationFrame(draw);
  }

  function move(event) {
    if (!pointCount || event.isPrimary === false) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    if (x < 0 || x > rect.width || y < 0 || y > rect.height) return;
    const time = performance.now();
    // 保留已经走过的轨迹，只合并尚未跨过一个间距的活动端点。
    const head = path.at(-1);
    if (head?.moving && time - head.time < 90) path.pop();
    const last = path.at(-1);
    let moving = false;
    if (last && time - last.time < 90) {
      const dx = x - last.x,
        dy = y - last.y;
      const steps = Math.hypot(dx, dy) / STEP;
      // 沿快速划过的线段补点，慢速移动时合并相邻采样。
      moving = steps % 1 !== 0;
      for (let i = Math.max(1, Math.ceil(steps) - TRAIL_LENGTH); i < steps; i++) {
        const t = i / steps;
        path.push({ x: last.x + t * dx, y: last.y + t * dy, time: last.time + t * (time - last.time) });
      }
    }
    path.push({ x, y, time, moving });
    if (path.length > TRAIL_LENGTH) path.splice(0, path.length - TRAIL_LENGTH);
    redraw();
  }

  function palette() {
    if (!uniforms) return;
    const style = getComputedStyle(heading);
    for (const [location, variable] of [
      [uniforms.ink, "--foreground"],
      [uniforms.copper, "--copper-300"],
    ]) {
      const hex = style.getPropertyValue(variable).trim();
      gl.uniform3fv(
        location,
        hex.match(/[\da-f]{2}/gi).map((channel) => parseInt(channel, 16) / 255),
      );
    }
    redraw();
  }

  function reset() {
    cancelAnimationFrame(frame);
    frame = pointCount = path.length = 0;
    heading.removeAttribute("data-particles");
  }

  function resize() {
    if (!uniforms) return;
    reset();
    if (!motion.matches) return;
    const bounds = heading.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const sample = sampleGlyphs(heading, bounds);
    if (!sample?.vertices.length) return;
    const { vertices, pitch } = sample;
    const width = bounds.width + 2 * PADDING,
      height = bounds.height + 2 * PADDING;
    const ratio = Math.min(3, Math.max(2, devicePixelRatio));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.viewport, width, height);
    gl.uniform1f(uniforms.pixelRatio, ratio);
    gl.uniform1f(uniforms.pitch, pitch);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    pointCount = vertices.length / 5;
    draw();
    if (gl.getError() === gl.NO_ERROR && !gl.isContextLost()) heading.setAttribute("data-particles", "");
    else reset();
  }

  function initialize() {
    const program = makeProgram(gl);
    if (!program) return;
    const names = ["viewport", "pixelRatio", "pitch", "ink", "copper", "trail", "count"];
    uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const [name, size, offset] of [
      ["position", 2, 0],
      ["grain", 3, 8],
    ]) {
      const index = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 20, offset);
    }
    palette();
  }
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    uniforms = null;
    reset();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    initialize();
    resize();
  });
  heading.append(canvas);
  initialize();
  new ResizeObserver(resize).observe(heading);
  motion.addEventListener("change", resize);
  new MutationObserver(palette).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  heading.closest(".hero").addEventListener("pointermove", move, { passive: true });
}

const motion = matchMedia("(prefers-reduced-motion: no-preference) and (forced-colors: none)");
function enable() {
  if (!motion.matches) return;
  motion.removeEventListener("change", enable);
  document.fonts.ready.then(() => start(document.querySelector("#headline")));
}
motion.addEventListener("change", enable);
enable();
