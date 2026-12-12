import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';

const SKEL_REF = {
  center: [-0.667999267578125, -109.74665069580078, 817.0244853496552],
  scale: 0.0025
};

const SYSTEM_COLORS = {
  skeleton: { color: 0xeae2d0, roughness: 0.48, metalness: 0.04 },
  muscles: { color: 0xc2413b, roughness: 0.56, metalness: 0.03 },
  heart: { color: 0xb91c1c, roughness: 0.36, metalness: 0.05 },
  brain: { color: 0xf2b5c4, roughness: 0.44, metalness: 0.02 },
  lungs: { color: 0xe88388, roughness: 0.52, metalness: 0.02 },
  liver: { color: 0x7c2d23, roughness: 0.34, metalness: 0.04 },
  kidneys: { color: 0x9b3733, roughness: 0.38, metalness: 0.04 },
  stomach: { color: 0xd47c71, roughness: 0.45, metalness: 0.02 },
  intestines: { color: 0xd99282, roughness: 0.46, metalness: 0.02 },
  bladder: { color: 0xd98a7c, roughness: 0.44, metalness: 0.02 },
  reproductive: { color: 0xd96b7e, roughness: 0.42, metalness: 0.03 },
  vessels: { color: 0xdc2626, roughness: 0.36, metalness: 0.06 }
};

/**
 * Modular GLB Loader with BodyParts3D millimeter alignment, lazy loading,
 * material tuning, and automatic procedural fallback geometry.
 */
export class AnatomyModelLoader {
  constructor(catalog) {
    this.catalog = catalog;
    this.gltfLoader = new GLTFLoader();
    this.cache = new Map();
    this.structByKeyAndMesh = new Map();

    for (const s of catalog.structures) {
      this.structByKeyAndMesh.set(`${s.modelKey}:${s.meshName}`, s);
    }
  }

  /**
   * Loads a model group for the Full Body View, aligned to shared skeleton world space.
   */
  async loadBodyModule(modelKey) {
    if (this.cache.has(`body:${modelKey}`)) {
      return this.cache.get(`body:${modelKey}`);
    }

    let group;
    if (modelKey === 'lymphatic') {
      group = this.buildLymphaticGroup();
    } else {
      try {
        const gltf = await this.loadGLTF(`./assets/models/${modelKey}.glb`);
        group = gltf.scene;
        this.alignToSkeletonSpace(group, modelKey);
        this.decorateMeshes(group, modelKey);
      } catch (err) {
        console.warn(`[AnatomyModelLoader] Fallback procedural para "${modelKey}":`, err.message);
        group = this.buildProceduralBodyFallback(modelKey);
      }
    }

    group.name = `module-${modelKey}`;
    this.cache.set(`body:${modelKey}`, group);
    return group;
  }

  /**
   * Loads a centered, normalized standalone organ model for the Organ View.
   */
  async loadStandaloneOrgan(organKey) {
    const cacheKey = `organ:${organKey}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    let group;
    try {
      const gltf = await this.loadGLTF(`./assets/models/${organKey}.glb`);
      group = gltf.scene;
      this.decorateMeshes(group, organKey);
    } catch (err) {
      console.warn(`[AnatomyModelLoader] Fallback procedural órgano "${organKey}":`, err.message);
      group = this.buildProceduralOrganFallback(organKey);
    }

    // Center & normalize scale to fit ~2.2 units diameter
    const box = new THREE.Box3().setFromObject(group);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const normScale = 2.15 / maxDim;

    const wrapper = new THREE.Group();
    wrapper.name = `standalone-${organKey}`;
    group.position.sub(center);
    wrapper.add(group);
    wrapper.scale.setScalar(normScale);

    // Recompute centered mesh bounds in wrapper space for hotspots
    wrapper.updateMatrixWorld(true);
    this.cache.set(cacheKey, wrapper);
    return wrapper;
  }

  loadGLTF(url) {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });
  }

  alignToSkeletonSpace(group, modelKey) {
    if (modelKey === 'skeleton') return;

    if (modelKey === 'reproductive') {
      // HuBMAP female uterus/ovaries normalized to female pelvis behind bladder
      const s = (SKEL_REF.scale * 1000) / 16;
      group.scale.setScalar(s);
      group.position.set(0, 0.05, -0.02);
      return;
    }

    const t = this.catalog.modelTransforms?.[modelKey];
    if (!t) return;

    const center = t.centerMm || t.center;
    const scale = t.scale;
    if (!center || !scale) return;

    const relScale = SKEL_REF.scale / scale;
    group.scale.setScalar(relScale);
    group.position.set(
      (center[0] - SKEL_REF.center[0]) * SKEL_REF.scale,
      (center[2] - SKEL_REF.center[2]) * SKEL_REF.scale,
      -(center[1] - SKEL_REF.center[1]) * SKEL_REF.scale
    );
  }

  decorateMeshes(group, modelKey) {
    const baseCfg = SYSTEM_COLORS[modelKey] || { color: 0xd1d5db, roughness: 0.5, metalness: 0.05 };
    group.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;

      const meshName = child.name || child.parent?.name || '';
      const struct = this.structByKeyAndMesh.get(`${modelKey}:${meshName}`);

      // Clone material so each structure can be highlighted or faded independently
      const origColor = child.material?.color ? child.material.color.clone() : new THREE.Color(baseCfg.color);
      let finalColor = origColor;

      if (modelKey === 'vessels') {
        const isVein = /vein|cava|azygos|saphenous|jugular|cephalic|basilic|portal/i.test(meshName);
        finalColor = new THREE.Color(isVein ? 0x2563eb : 0xdc2626);
      } else if (modelKey === 'skeleton') {
        finalColor = new THREE.Color(/cartilage|disc/i.test(meshName) ? 0x93c5fd : 0xeae2d0);
      } else if (modelKey === 'muscles') {
        finalColor = new THREE.Color(/aponeurosis|tendon|linea-alba/i.test(meshName) ? 0xe2d9cc : 0xc6463b);
      } else if (modelKey === 'heart') {
        if (/vena|atrium/i.test(meshName)) {
          finalColor = new THREE.Color(/right-atrium|vena/.test(meshName) ? 0x3b82f6 : 0xb91c1c);
        } else if (/aort|coronary/i.test(meshName)) {
          finalColor = new THREE.Color(0xef4444);
        } else if (/pulmonary-trunk/i.test(meshName)) {
          finalColor = new THREE.Color(0x6366f1);
        } else {
          finalColor = new THREE.Color(0xb91c1c);
        }
      } else if (modelKey === 'lungs') {
        if (/FMA7394|FMA26661|FMA26662/.test(meshName)) {
          finalColor = new THREE.Color(0xcbd5e1);
        } else {
          finalColor = new THREE.Color(0xe88388);
        }
      }

      child.material = new THREE.MeshStandardMaterial({
        color: finalColor,
        roughness: baseCfg.roughness,
        metalness: baseCfg.metalness,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0
      });

      child.userData.modelKey = modelKey;
      child.userData.meshName = meshName;
      child.userData.structure = struct || null;
      child.userData.baseOpacity = 1;
      child.userData.origPosition = child.position.clone();
    });
  }

  /**
   * Generates lightweight anatomical lymphatic nodes and ducts in skeleton world space.
   */
  buildLymphaticGroup() {
    const group = new THREE.Group();
    const lymphItems = this.catalog.structures.filter((s) => s.modelKey === 'lymphatic');

    for (const item of lymphItems) {
      const [sx, sy, sz] = item.proceduralScale || [0.03, 0.03, 0.03];
      const isDuct = item.slug === 'thoracic-duct';
      const geo = isDuct
        ? new THREE.CylinderGeometry(sx, sx * 1.15, sy * 2, 12)
        : new THREE.SphereGeometry(1, 16, 12);

      const mat = new THREE.MeshStandardMaterial({
        color: item.slug === 'thymus-gland' ? 0xf59e0b : 0x2dd4bf,
        roughness: 0.35,
        metalness: 0.05,
        emissive: new THREE.Color(0x0d9488),
        emissiveIntensity: 0.18
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = item.meshName;
      const [px, py, pz] = item.proceduralPos || [0, 0, 0];
      mesh.position.set(px, py, pz);
      if (!isDuct) mesh.scale.set(sx, sy, sz);

      mesh.castShadow = true;
      mesh.userData.modelKey = 'lymphatic';
      mesh.userData.meshName = item.meshName;
      mesh.userData.structure = item;
      mesh.userData.baseOpacity = 1;
      mesh.userData.origPosition = mesh.position.clone();
      group.add(mesh);
    }
    return group;
  }

  /**
   * Procedural fallback geometry for Full Body if GLBs are missing or blocked (e.g., file://).
   */
  buildProceduralBodyFallback(modelKey) {
    const group = new THREE.Group();
    const items = this.catalog.structures.filter((s) => s.modelKey === modelKey);
    const cfg = SYSTEM_COLORS[modelKey] || { color: 0xe2e8f0, roughness: 0.5, metalness: 0.05 };

    // Anchor procedural pieces around realistic anatomical regions
    const regionCenters = {
      cabeza_cuello: [0, 1.62, 0],
      torax: [0, 0.92, 0],
      abdomen: [0, 0.25, 0],
      pelvis: [0, -0.18, 0],
      extremidad_superior: [0.48, 0.52, 0],
      extremidad_inferior: [0.22, -0.95, 0]
    };

    items.forEach((item, idx) => {
      const base = regionCenters[item.region] || [0, 0, 0];
      const sideSign = /left|izquierd/i.test(item.slug) ? 1 : (/right|derech/i.test(item.slug) ? -1 : 0);
      const jitter = ((idx % 9) - 4) * 0.032;

      const geo = modelKey === 'skeleton'
        ? new THREE.CylinderGeometry(0.025, 0.025, 0.12, 10)
        : new THREE.SphereGeometry(0.042, 12, 10);

      const mat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: cfg.metalness
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = item.meshName;
      mesh.position.set(
        (sideSign !== 0 ? sideSign * Math.abs(base[0] || 0.14) : base[0]) + jitter * 0.6,
        base[1] + ((idx % 7) - 3) * 0.055,
        base[2] + ((idx % 5) - 2) * 0.025
      );
      mesh.userData.modelKey = modelKey;
      mesh.userData.meshName = item.meshName;
      mesh.userData.structure = item;
      mesh.userData.baseOpacity = 1;
      mesh.userData.origPosition = mesh.position.clone();
      group.add(mesh);
    });

    return group;
  }

  /**
   * Procedural fallback geometry for dedicated Organ View (Corazón, Cerebro, Pulmones).
   */
  buildProceduralOrganFallback(organKey) {
    const group = new THREE.Group();
    const items = this.catalog.structures.filter((s) => s.modelKey === organKey);

    if (organKey === 'heart') {
      const specs = {
        'ventricular-wall': { geo: new THREE.SphereGeometry(0.65, 24, 20), pos: [0, -0.15, 0], scale: [0.9, 1.15, 0.8], color: 0xb91c1c },
        'left-ventricle': { geo: new THREE.SphereGeometry(0.45, 20, 18), pos: [0.18, -0.2, 0.08], scale: [0.85, 1.1, 0.85], color: 0xdc2626 },
        'right-ventricle': { geo: new THREE.SphereGeometry(0.42, 20, 18), pos: [-0.22, -0.15, 0.12], scale: [0.85, 1.0, 0.8], color: 0xef4444 },
        'right-atrium': { geo: new THREE.SphereGeometry(0.32, 18, 16), pos: [-0.36, 0.36, 0.02], scale: [1, 0.9, 0.9], color: 0x3b82f6 },
        'left-atrium': { geo: new THREE.SphereGeometry(0.3, 18, 16), pos: [0.28, 0.38, -0.1], scale: [1, 0.9, 0.9], color: 0xe11d48 },
        'ascending-aorta': { geo: new THREE.CylinderGeometry(0.14, 0.16, 0.55, 18), pos: [0.05, 0.58, 0], scale: [1, 1, 1], color: 0xef4444 },
        'aortic-arch': { geo: new THREE.TorusGeometry(0.28, 0.12, 14, 28, Math.PI), pos: [0.12, 0.82, 0], scale: [1, 1, 1], color: 0xef4444 },
        'pulmonary-trunk': { geo: new THREE.CylinderGeometry(0.12, 0.13, 0.52, 16), pos: [-0.14, 0.55, 0.16], scale: [1, 1, 1], color: 0x6366f1 },
        'superior-vena-cava': { geo: new THREE.CylinderGeometry(0.11, 0.12, 0.6, 16), pos: [-0.38, 0.72, -0.04], scale: [1, 1, 1], color: 0x2563eb },
        'left-coronary': { geo: new THREE.TorusGeometry(0.36, 0.035, 10, 24, 1.6), pos: [0.16, 0.08, 0.45], scale: [1, 1, 1], color: 0xfb7185 },
        'right-coronary': { geo: new THREE.TorusGeometry(0.34, 0.035, 10, 24, 1.5), pos: [-0.18, 0.04, 0.44], scale: [1, 1, 1], color: 0xfb7185 }
      };
      for (const item of items) {
        const sp = specs[item.meshName] || { geo: new THREE.SphereGeometry(0.2, 14, 12), pos: [0, 0, 0], scale: [1, 1, 1], color: 0xb91c1c };
        const mesh = new THREE.Mesh(sp.geo, new THREE.MeshStandardMaterial({ color: sp.color, roughness: 0.36 }));
        mesh.name = item.meshName;
        mesh.position.set(...sp.pos);
        mesh.scale.set(...sp.scale);
        mesh.userData = { modelKey: organKey, meshName: item.meshName, structure: item, baseOpacity: 1, origPosition: mesh.position.clone() };
        group.add(mesh);
      }
      return group;
    }

    if (organKey === 'brain') {
      const specs = {
        'left-frontal': [0.32, 0.25, 0.48, 0.45],
        'right-frontal': [-0.32, 0.25, 0.48, 0.45],
        'left-parietal': [0.34, 0.45, -0.05, 0.42],
        'right-parietal': [-0.34, 0.45, -0.05, 0.42],
        'left-temporal': [0.52, -0.05, 0.05, 0.36],
        'right-temporal': [-0.52, -0.05, 0.05, 0.36],
        'left-occipital': [0.25, 0.15, -0.56, 0.36],
        'right-occipital': [-0.25, 0.15, -0.56, 0.36],
        'cerebellum': [0, -0.35, -0.45, 0.38],
        'pons': [0, -0.36, -0.05, 0.18],
        'medulla': [0, -0.62, -0.1, 0.14],
        'midbrain': [0, -0.16, -0.05, 0.15]
      };
      for (const item of items) {
        const sp = specs[item.meshName] || [0, 0, 0, 0.2];
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(sp[3], 22, 18),
          new THREE.MeshStandardMaterial({ color: item.meshName === 'cerebellum' ? 0xe598b2 : 0xf2b5c4, roughness: 0.44 })
        );
        mesh.name = item.meshName;
        mesh.position.set(sp[0], sp[1], sp[2]);
        mesh.userData = { modelKey: organKey, meshName: item.meshName, structure: item, baseOpacity: 1, origPosition: mesh.position.clone() };
        group.add(mesh);
      }
      return group;
    }

    // Lungs procedural fallback
    const trachea = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4 }));
    trachea.name = 'FMA7394';
    trachea.position.set(0, 0.55, 0);
    group.add(trachea);

    items.forEach((item, idx) => {
      if (item.meshName === 'FMA7394') return;
      const isLeft = /left|737|738|26662/i.test(item.name + item.meshName);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 18, 14),
        new THREE.MeshStandardMaterial({ color: 0xe88388, roughness: 0.5 })
      );
      mesh.name = item.meshName;
      mesh.position.set((isLeft ? 0.45 : -0.45), 0.3 - (idx % 5) * 0.22, ((idx % 3) - 1) * 0.15);
      mesh.scale.set(0.95, 1.15, 0.85);
      mesh.userData = { modelKey: organKey, meshName: item.meshName, structure: item, baseOpacity: 1, origPosition: mesh.position.clone() };
      group.add(mesh);
    });
    return group;
  }
}

