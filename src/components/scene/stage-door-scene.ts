import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  Shape,
  SphereGeometry,
  SpotLight,
  WebGLRenderer,
} from "three";

const HALF = 0.8;
const SPRING = 1.7;
const DUST = 220;

function arch<T extends Path>(path: T, left: number): T {
  path.moveTo(left, 0);
  path.lineTo(left, SPRING);
  path.absarc(left + HALF, SPRING, HALF, Math.PI, 0, true);
  path.lineTo(left + HALF * 2, 0);
  path.closePath();
  return path;
}

export function createStageDoor(host: HTMLElement, initialOpen: number) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
  host.appendChild(renderer.domElement);

  const black = new Color("#080808");
  const scene = new Scene();
  scene.background = black;
  scene.fog = new FogExp2(black, 0.085);
  const camera = new PerspectiveCamera(32, 1, 0.1, 40);

  const wallShape = new Shape().moveTo(-14, 0).lineTo(14, 0).lineTo(14, 9).lineTo(-14, 9).closePath();
  wallShape.holes.push(arch(new Path(), -HALF));
  const wall = new Mesh(
    new ExtrudeGeometry(wallShape, { depth: 0.3, bevelEnabled: false, curveSegments: 40 }),
    new MeshStandardMaterial({ color: "#1b1b1b", roughness: 0.92 }),
  );
  wall.castShadow = true;

  const floor = new Mesh(
    new PlaneGeometry(28, 24),
    new MeshStandardMaterial({ color: "#2c2c2c", roughness: 0.7, metalness: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const glow = new Mesh(new PlaneGeometry(12, 14), new MeshBasicMaterial({ color: "#c9f5df", fog: false }));
  glow.position.set(0, 2, -2.2);

  // The leaf hangs from its left edge, so rotating the group swings it on the hinge.
  const leaf = new Mesh(
    new ExtrudeGeometry(arch(new Shape(), 0), { depth: 0.07, bevelEnabled: false, curveSegments: 40 }),
    new MeshStandardMaterial({ color: "#202422", roughness: 0.55, metalness: 0.25 }),
  );
  leaf.castShadow = true;
  const hinge = new Group();
  hinge.position.set(-HALF, 0, 0.02);
  hinge.add(leaf);

  const tally = new Mesh(new SphereGeometry(0.055, 20, 20), new MeshBasicMaterial({ color: "#ff5a5f" }));
  tally.position.set(0, SPRING + HALF + 0.32, 0.34);

  const stageLight = new SpotLight("#a9f0cd", 260, 26, 0.6, 0.35, 1.6);
  stageLight.position.set(0.5, 4.1, -6);
  stageLight.target.position.set(-0.2, 0, 2.6);
  stageLight.castShadow = true;
  stageLight.shadow.mapSize.set(2048, 2048);
  stageLight.shadow.bias = -0.0004;
  stageLight.shadow.radius = 5;

  const seeds = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i += 1) {
    seeds[i * 3] = (Math.random() - 0.5) * 2.6;
    seeds[i * 3 + 1] = Math.random() * 2.6;
    seeds[i * 3 + 2] = Math.random() * 4.2;
  }
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute("position", new BufferAttribute(seeds, 3));
  const dustMaterial = new PointsMaterial({
    color: "#d8fbe9",
    size: 0.016,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const dust = new Points(dustGeometry, dustMaterial);

  scene.add(wall, floor, glow, hinge, tally, stageLight, stageLight.target, dust);
  scene.add(new HemisphereLight("#ffffff", "#000000", 0.16));

  let target = initialOpen;
  let current = still ? initialOpen : 0;
  let pointerX = 0;
  let pointerY = 0;
  let lookX = 0;
  let lookY = 0;
  let frame = 0;
  let last = 0;
  let onScreen = true;

  function draw(time: number) {
    hinge.rotation.y = -current * 1.9;
    dustMaterial.opacity = 0.15 + current * 0.55;
    dust.position.y = Math.sin(time * 0.00025) * 0.12;
    dust.rotation.y = Math.sin(time * 0.00012) * 0.08;
    camera.position.set(1.5 + lookX * 0.55, 1.75 - lookY * 0.25, 8.6);
    camera.lookAt(0, 1.35, 0);
    renderer.render(scene, camera);
  }

  function loop(time: number) {
    frame = requestAnimationFrame(loop);
    const step = Math.min(0.05, (time - last) / 1000);
    last = time;
    const ease = 1 - Math.exp(-step * 2.6);
    current += (target - current) * ease;
    lookX += (pointerX - lookX) * ease;
    lookY += (pointerY - lookY) * ease;
    draw(time);
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (still) draw(0);
    else if (onScreen && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }

  function onPointer(event: PointerEvent) {
    pointerX = (event.clientX / window.innerWidth) * 2 - 1;
    pointerY = (event.clientY / window.innerHeight) * 2 - 1;
  }

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Wide heroes keep their copy on the left, so the door sits right of centre.
    const shift = camera.aspect > 1.9 ? width * 0.24 : 0;
    camera.setViewOffset(width, height, -shift, 0, width, height);
    draw(performance.now());
  });
  resize.observe(host);
  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    sync();
  });
  visibility.observe(host);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pointermove", onPointer);
  sync();

  return {
    setOpen(value: number) {
      target = value;
      if (still) {
        current = value;
        draw(0);
      }
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pointermove", onPointer);
      scene.traverse((object) => {
        if (object instanceof Mesh || object instanceof Points) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
      stageLight.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
