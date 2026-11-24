import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/** رسم الأسنان ثلاثي الأبعاد: قوس الأسنان العلوي والسفلي بـ three.js، تدوير بالماوس، وتحديد سن بالضغط. */

const COLORS = { sound: 0xf6efe6, decay: 0x8a4b2a, filling: 0x9aa7b4, crown: 0xe2b64a, rct: 0xf1d4cf, implant: 0x8794a2, affected: 0xe0743a, missing: 0xd9cfc4 };
const VIEW_CAMERA = {
  front: [0, 0, 15], upper: [0, 15, 0.01], lower: [0, -15, 0.01], right: [-15, 0, 0.01], left: [15, 0, 0.01],
};

function labelSprite(text) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 40px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#6B5749';
  g.fillText(String(text), 64, 34);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sprite.scale.set(1.3, 0.65, 1);
  return sprite;
}

function buildTooth({ upper, state, inPlan, selected, scale }) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: COLORS[state] || COLORS.sound, roughness: 0.45, metalness: state === 'crown' || state === 'implant' ? 0.55 : 0.05, transparent: state === 'missing', opacity: state === 'missing' ? 0.25 : 1 });
  const dir = upper ? 1 : -1; // roots point away from the bite plane
  const crown = new THREE.Mesh(new THREE.CapsuleGeometry(0.34 * scale, 0.35 * scale, 6, 14), mat);
  crown.position.y = -dir * 0.45 * scale;
  crown.scale.set(1, 1, 0.8);
  g.add(crown);
  if (state === 'implant') {
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.08 * scale, 1.2 * scale, 10), new THREE.MeshStandardMaterial({ color: 0x73808d, metalness: 0.7, roughness: 0.3 }));
    screw.position.y = dir * 0.55 * scale;
    g.add(screw);
  } else if (state !== 'missing') {
    const rootMat = new THREE.MeshStandardMaterial({ color: state === 'rct' ? 0xc0453a : 0xe8dccd, roughness: 0.6 });
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.2 * scale, 1.1 * scale, 10), rootMat);
    root.position.y = dir * 0.65 * scale;
    root.rotation.z = upper ? 0 : Math.PI;
    g.add(root);
  }
  if (inPlan) {
    const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CapsuleGeometry(0.4 * scale, 0.4 * scale, 2, 8)), new THREE.LineBasicMaterial({ color: 0xea580c }));
    ring.position.copy(crown.position);
    g.add(ring);
  }
  if (selected) {
    mat.emissive = new THREE.Color(0xea580c);
    mat.emissiveIntensity = 0.45;
    g.scale.setScalar(1.15);
  }
  return g;
}

export default function DentalChart3D({ upper, lower, stateOf, inPlan, selected, onPick, textOf, view, primary, onUnavailable }) {
  const mountRef = useRef(null);
  const apiRef = useRef({});

  // scene lifecycle: built once, torn down on unmount
  useEffect(() => {
    const mount = mountRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      onUnavailable?.();
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(...VIEW_CAMERA.front);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(4, 8, 10);
    scene.add(sun);
    const teethGroup = new THREE.Group();
    scene.add(teethGroup);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 7;
    controls.maxDistance = 24;
    controls.enableDamping = true;

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    let frame = 0;
    let target = null;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (target) {
        camera.position.lerp(target, 0.12);
        if (camera.position.distanceTo(target) < 0.02) target = null;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    // click (not drag) picks a tooth
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let down = null;
    const onDown = (e) => { down = [e.clientX, e.clientY]; };
    const onUp = (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(teethGroup.children, true)[0];
      let o = hit?.object;
      while (o && o.userData.n === undefined) o = o.parent;
      if (o) apiRef.current.onPick?.(o.userData.n);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    apiRef.current = {
      teethGroup, setTarget: (v) => { target = new THREE.Vector3(...v); },
      onPick,
      dispose: () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onDown);
        renderer.domElement.removeEventListener('pointerup', onUp);
        controls.dispose();
        teethGroup.traverse((o) => {
          o.geometry?.dispose?.();
          if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); }
        });
        renderer.dispose();
        mount.removeChild(renderer.domElement);
      },
    };
    return () => apiRef.current.dispose?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // rebuild the arches when data changes
  useEffect(() => {
    const api = apiRef.current;
    if (!api.teethGroup) return;
    api.onPick = onPick;
    const grp = api.teethGroup;
    while (grp.children.length) {
      const old = grp.children.pop();
      old.traverse((o) => { o.geometry?.dispose?.(); if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); } });
    }
    const scale = primary ? 0.8 : 1;
    const place = (teeth, isUpper) => teeth.forEach((n, i) => {
      const t = teeth.length === 1 ? 0.5 : i / (teeth.length - 1);
      const phi = (t - 0.5) * Math.PI * 0.92;
      const rx = (primary ? 4.2 : 5.2);
      const rz = (primary ? 3.2 : 4.2);
      const tooth = buildTooth({ upper: isUpper, state: stateOf(n), inPlan: inPlan(n), selected: selected === n, scale });
      tooth.userData.n = n;
      tooth.position.set(Math.sin(phi) * rx, isUpper ? 0.9 : -0.9, -Math.cos(phi) * rz + rz * 0.35);
      tooth.rotation.y = -phi;
      const label = labelSprite(textOf(n));
      label.position.set(0, isUpper ? 1.9 : -1.9, 0.6);
      tooth.add(label);
      grp.add(tooth);
    });
    place(upper, true);
    place(lower, false);
  }, [upper, lower, stateOf, inPlan, selected, textOf, primary]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { apiRef.current.onPick = onPick; }, [onPick]);

  useEffect(() => { apiRef.current.setTarget?.(VIEW_CAMERA[view] || VIEW_CAMERA.front); }, [view]);

  return <div ref={mountRef} className="dental-ct-3d" aria-label="رسم الأسنان ثلاثي الأبعاد — اسحب للتدوير" />;
}
