import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

/**
 * Manages the Three.js WebGL stage, environment lighting, soft shadows,
 * touch-ready OrbitControls, camera fly-to transitions, and raycasting.
 */
export class SceneManager {
  constructor(containerEl, onMeshClick) {
    this.container = containerEl;
    this.onMeshClick = onMeshClick;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = null;
    this.clickableMeshes = [];
    this.highlightedMesh = null;
    this.cameraTween = null;

    this.initRenderer();
    this.initSceneAndLights();
    this.initControls();
    this.bindEvents();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);
  }

  initSceneAndLights() {
    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.65;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      42,
      this.container.clientWidth / Math.max(1, this.container.clientHeight),
      0.05,
      100
    );
    this.camera.position.set(1.2, 0.35, 5.4);

    // Key light with soft shadows
    const keyLight = new THREE.DirectionalLight(0xfff6ed, 1.85);
    keyLight.position.set(3.2, 5.0, 4.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -2.8;
    keyLight.shadow.camera.right = 2.8;
    keyLight.shadow.camera.top = 2.8;
    keyLight.shadow.camera.bottom = -2.8;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Cool anatomical rim & fill lights
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    rimLight.position.set(-4.0, 2.5, -3.5);
    this.scene.add(rimLight);

    const coralFill = new THREE.DirectionalLight(0xfb7185, 0.45);
    coralFill.position.set(2.5, -1.5, -3.0);
    this.scene.add(coralFill);

    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x0f172a, 0.55);
    this.scene.add(hemi);

    // Subtle diagnostic floor disc
    const floorGeo = new THREE.CircleGeometry(1.65, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x081022,
      roughness: 0.85,
      metalness: 0.15,
      transparent: true,
      opacity: 0.55
    });
    this.floorDisc = new THREE.Mesh(floorGeo, floorMat);
    this.floorDisc.rotation.x = -Math.PI / 2;
    this.floorDisc.position.y = -2.08;
    this.floorDisc.receiveShadow = true;
    this.scene.add(this.floorDisc);

    // Glowing calibration ring
    const ringGeo = new THREE.RingGeometry(1.42, 1.46, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide
    });
    this.floorRing = new THREE.Mesh(ringGeo, ringMat);
    this.floorRing.rotation.x = -Math.PI / 2;
    this.floorRing.position.y = -2.075;
    this.scene.add(this.floorRing);

    // Root groups: full body vs dedicated organ stage
    this.bodyRoot = new THREE.Group();
    this.organRoot = new THREE.Group();
    this.organRoot.visible = false;
    this.scene.add(this.bodyRoot);
    this.scene.add(this.organRoot);
  }

  initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.7;
    this.controls.minDistance = 0.65;
    this.controls.maxDistance = 12;
    this.controls.target.set(0, 0.05, 0);
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };
  }

  bindEvents() {
    window.addEventListener('resize', () => this.onResize());

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointerup', (e) => {
      if (!this.pointerDownPos) return;
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      this.pointerDownPos = null;
      if (Math.hypot(dx, dy) > 7) return; // Dragged orbit, ignore tap

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.pickAtPointer();
    });
  }

  onResize() {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setClickableMeshes(meshes) {
    this.clickableMeshes = meshes;
  }

  pickAtPointer() {
    if (!this.clickableMeshes.length) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);
    const visibleHit = hits.find((h) => h.object.visible && this.isParentVisible(h.object));
    if (visibleHit && this.onMeshClick) {
      this.onMeshClick(visibleHit.object);
    }
  }

  isParentVisible(obj) {
    let curr = obj;
    while (curr) {
      if (!curr.visible) return false;
      curr = curr.parent;
    }
    return true;
  }

  highlightMesh(mesh) {
    if (this.highlightedMesh && this.highlightedMesh !== mesh) {
      this.restoreMeshHighlight(this.highlightedMesh);
    }
    if (!mesh) {
      this.highlightedMesh = null;
      return;
    }
    this.highlightedMesh = mesh;
    if (!mesh.userData._origEmissive) {
      mesh.userData._origEmissive = mesh.material.emissive ? mesh.material.emissive.clone() : new THREE.Color(0x000000);
      mesh.userData._origEmissiveIntensity = mesh.material.emissiveIntensity ?? 0;
    }
    if (mesh.material.emissive) {
      mesh.material.emissive.setHex(0xf43f5e);
      mesh.material.emissiveIntensity = 0.55;
    }
  }

  restoreMeshHighlight(mesh) {
    if (!mesh || !mesh.material || !mesh.material.emissive) return;
    if (mesh.userData._origEmissive) {
      mesh.material.emissive.copy(mesh.userData._origEmissive);
      mesh.material.emissiveIntensity = mesh.userData._origEmissiveIntensity ?? 0;
    }
  }

  flyTo(position, target, durationMs = 550) {
    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos: position.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: target.clone(),
      startTime: performance.now(),
      duration: durationMs
    };
  }

  setPerspective(viewName) {
    const target = new THREE.Vector3(0, 0.05, 0);
    const presets = {
      front: new THREE.Vector3(0, 0.15, 5.4),
      back: new THREE.Vector3(0, 0.15, -5.4),
      side: new THREE.Vector3(5.3, 0.15, 0.1),
      perspective: new THREE.Vector3(2.2, 0.55, 4.9)
    };
    this.flyTo(presets[viewName] || presets.front, target, 600);
  }

  focusMesh(mesh, distanceScale = 2.4) {
    if (!mesh) return;
    const box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(0.25, size.length() * 0.5);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0, 0.2, 1).normalize();
    const targetCamPos = center.clone().addScaledVector(dir, Math.max(1.1, radius * distanceScale));
    this.flyTo(targetCamPos, center, 550);
  }

  update(now) {
    if (this.cameraTween) {
      const t = Math.min(1, (now - this.cameraTween.startTime) / this.cameraTween.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.cameraTween.startPos, this.cameraTween.endPos, ease);
      this.controls.target.lerpVectors(this.cameraTween.startTarget, this.cameraTween.endTarget, ease);
      if (t >= 1) this.cameraTween = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

/**
 * Starts the subtle floating particle backdrop on the 2D canvas behind WebGL.
 */
export function initAmbientParticles(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  const count = window.innerWidth < 768 ? 36 : 64;
  const particles = Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.9 + Math.random() * 1.9,
    vx: (Math.random() - 0.5) * 0.00018,
    vy: -0.00008 - Math.random() * 0.00022,
    hue: Math.random() > 0.78 ? '251,113,133' : '56,189,248',
    alpha: 0.16 + Math.random() * 0.35
  }));

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  function frame() {
    ctx.clearRect(0, 0, w, h);
    for (const p of particles) {
      p.x = (p.x + p.vx + 1) % 1;
      p.y = (p.y + p.vy + 1) % 1;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.hue}, ${p.alpha})`;
      ctx.fill();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

