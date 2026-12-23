import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  varying vec2 vUv;
  varying float vWave;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float wave = sin(pos.x * 1.35 + uTime * 0.52) * 0.24
               + sin(pos.x * 2.4 - pos.y * 1.2 + uTime * 0.38) * 0.13
               + cos(pos.y * 1.7 + uTime * 0.33) * 0.16;
    wave += uPointer.x * 0.32 * sin(pos.x * 1.1 + pos.y * 0.7 + uTime * 0.2);
    wave += uPointer.y * 0.22 * cos(pos.x * 0.8 - pos.y * 0.9);
    pos.z += wave;

    vWave = wave;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform vec3 uGold;
  varying vec2 vUv;
  varying float vWave;

  void main() {
    float folds = sin(vUv.x * 17.0 + vUv.y * 6.5 + uTime * 0.24 + vWave * 2.4) * 0.5 + 0.5;
    float bands = smoothstep(0.12, 0.92, folds);

    vec3 base = mix(uColorC, uColorB, smoothstep(0.0, 0.72, vUv.y + vWave * 0.55));
    base = mix(base, uColorA, bands * 0.58 * smoothstep(0.15, 1.0, vUv.x + 0.22));

    float sheen = pow(max(0.0, sin(vUv.x * 8.5 - uTime * 0.16 + vWave * 1.6)), 14.0);
    vec3 col = base + uGold * sheen * 0.5;

    float vignette = smoothstep(0.0, 0.4, vUv.x) * smoothstep(1.0, 0.62, vUv.x)
                   * smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    col = mix(base * 0.88, col, 0.3 + 0.7 * vignette);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function readThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  const pick = (name, fallback) => {
    const value = styles.getPropertyValue(name).trim();
    return value || fallback;
  };
  return {
    light: pick('--silk-light', '#e7c2bd'),
    mid: pick('--silk-mid', '#b4737f'),
    deep: pick('--silk-deep', '#7c3e4d'),
    gold: pick('--silk-gold', '#e9c98f'),
  };
}

/**
 * Silk-wave hero scene. Returns a dispose() function.
 * Caller must handle WebGL failure and reduced-motion by keeping the static fallback image.
 */
export async function initHero(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false }) ||
    canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) throw new Error('WebGL is not available');

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
  camera.position.set(0, 0, 3.4);

  const theme = readThemeColors();
  const uniforms = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uColorA: { value: new THREE.Color(theme.light) },
    uColorB: { value: new THREE.Color(theme.mid) },
    uColorC: { value: new THREE.Color(theme.deep) },
    uGold: { value: new THREE.Color(theme.gold) },
  };

  const geometry = new THREE.PlaneGeometry(6, 4, 140, 90);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  const group = new THREE.Group();
  group.add(mesh);
  scene.add(group);

  let viewportW = 1;
  let viewportH = 1;

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect?.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect?.height || window.innerHeight));
    viewportW = w;
    viewportH = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const visibleH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const visibleW = visibleH * camera.aspect;
    const scale = Math.max(visibleW / 6, visibleH / 4) * 1.28;
    group.scale.setScalar(scale);
  }

  const pointerTarget = { x: 0, y: 0 };
  const pointer = { x: 0, y: 0 };
  let tiltTarget = { x: 0, y: 0 };
  let tilt = { x: 0, y: 0 };

  function onPointerMove(event) {
    const w = viewportW || window.innerWidth;
    const h = viewportH || window.innerHeight;
    pointerTarget.x = (event.clientX / w) * 2 - 1;
    pointerTarget.y = (event.clientY / h) * 2 - 1;
    tiltTarget = { x: pointerTarget.y * 0.1, y: pointerTarget.x * 0.14 };
  }
  function onPointerLeave() {
    pointerTarget.x = 0;
    pointerTarget.y = 0;
    tiltTarget = { x: 0, y: 0 };
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onPointerLeave, { passive: true });

  function onThemeChange() {
    const next = readThemeColors();
    uniforms.uColorA.value.set(next.light);
    uniforms.uColorB.value.set(next.mid);
    uniforms.uColorC.value.set(next.deep);
    uniforms.uGold.value.set(next.gold);
  }
  document.addEventListener('wateen:theme-changed', onThemeChange);

  const resizeObserver = new ResizeObserver(resize);
  if (canvas.parentElement) resizeObserver.observe(canvas.parentElement);
  window.addEventListener('resize', resize, { passive: true });
  resize();

  // Pause rendering when the hero is off screen or the tab is hidden.
  let visible = true;
  let pageVisible = !document.hidden;
  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      updateRunning();
    },
    { threshold: 0.01 },
  );
  intersectionObserver.observe(canvas);

  function onVisibilityChange() {
    pageVisible = !document.hidden;
    updateRunning();
  }
  document.addEventListener('visibilitychange', onVisibilityChange);

  let running = false;
  const clock = new THREE.Clock();
  let elapsed = 0;

  function renderFrame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    pointer.x += (pointerTarget.x - pointer.x) * 0.045;
    pointer.y += (pointerTarget.y - pointer.y) * 0.045;
    tilt.x += (tiltTarget.x - tilt.x) * 0.04;
    tilt.y += (tiltTarget.y - tilt.y) * 0.04;

    uniforms.uTime.value = elapsed;
    uniforms.uPointer.value.set(pointer.x, pointer.y);

    group.rotation.x = tilt.x + Math.sin(elapsed * 0.22) * 0.025;
    group.rotation.y = tilt.y + Math.cos(elapsed * 0.18) * 0.03;
    group.position.x = pointer.x * 0.08;
    group.position.y = -pointer.y * 0.05;

    renderer.render(scene, camera);
  }

  function updateRunning() {
    const shouldRun = visible && pageVisible;
    if (shouldRun && !running) {
      running = true;
      clock.getDelta();
      renderer.setAnimationLoop(renderFrame);
    } else if (!shouldRun && running) {
      running = false;
      renderer.setAnimationLoop(null);
    }
  }
  updateRunning();

  return function dispose() {
    renderer.setAnimationLoop(null);
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('wateen:theme-changed', onThemeChange);
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  };
}
