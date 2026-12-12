import * as THREE from 'three';
import { SceneManager, initAmbientParticles } from './sceneManager.js';
import { AnatomyModelLoader } from './modelLoader.js';
import { AnimationController } from './animations.js';

const SYSTEM_MODULES = {
  esqueleto: ['skeleton'],
  musculos: ['muscles'],
  organos: ['heart', 'brain', 'lungs', 'liver', 'kidneys', 'stomach', 'intestines', 'reproductive'],
  venoso_linfatico: ['vessels', 'bladder', 'lymphatic']
};

const SYSTEM_LABELS = {
  esqueleto: 'Sistema Esquelético',
  musculos: 'Sistema Muscular',
  organos: 'Órganos y Vísceras',
  venoso_linfatico: 'Venoso / Linfático y Pélvico'
};

const REGION_PRESETS = [
  {
    id: 'cabeza_cuello',
    icon: '🧠',
    name: 'Cabeza y Cuello',
    camPos: [0.55, 1.55, 2.1],
    target: [0, 1.48, 0],
    groups: [
      { label: 'Cerebro (Vista 3D)', organ: 'brain' },
      { label: 'Hueso frontal', slug: 'frontal-bone' },
      { label: 'Mandíbula', slug: 'mandible' },
      { label: 'Arterias carótidas', slug: 'carotid-arteries' },
      { label: 'Venas yugulares', slug: 'jugular-veins' }
    ]
  },
  {
    id: 'torax',
    icon: '🫁',
    name: 'Tórax',
    camPos: [0.65, 0.92, 2.35],
    target: [0, 0.86, 0],
    groups: [
      { label: 'Corazón (Vista 3D)', organ: 'heart' },
      { label: 'Pulmones (Vista 3D)', organ: 'lungs' },
      { label: 'Diafragma', slug: 'diaphragm' },
      { label: 'Pectoral mayor', slug: 'pectoralis-major' },
      { label: 'Timo', slug: 'thymus-gland' }
    ]
  },
  {
    id: 'abdomen',
    icon: '🫃',
    name: 'Abdomen',
    camPos: [0.6, 0.35, 2.25],
    target: [0, 0.25, 0],
    groups: [
      { label: 'Hígado', slug: 'liver' },
      { label: 'Estómago', slug: 'stomach' },
      { label: 'Riñón derecho', slug: 'right-kidney' },
      { label: 'Bazo', slug: 'spleen' },
      { label: 'Recto del abdomen', slug: 'rectus-abdominis' }
    ]
  },
  {
    id: 'pelvis',
    icon: '🦴',
    name: 'Pelvis',
    camPos: [0.55, -0.1, 2.15],
    target: [0, -0.18, 0],
    groups: [
      { label: 'Vejiga urinaria', slug: 'urinary-bladder' },
      { label: 'Hueso sacro', slug: 'sacrum' },
      { label: 'Próstata', slug: 'prostate' },
      { label: 'Cuerpo del útero', slug: 'body' }
    ]
  },
  {
    id: 'extremidad_superior',
    icon: '💪',
    name: 'Extremidad Superior',
    camPos: [1.55, 0.62, 2.35],
    target: [0.42, 0.55, 0],
    groups: [
      { label: 'Bíceps braquial', slug: 'biceps-brachii' },
      { label: 'Húmero derecho', slug: 'right-humerus' },
      { label: 'Radio derecho', slug: 'right-radius' }
    ]
  },
  {
    id: 'extremidad_inferior',
    icon: '🦵',
    name: 'Extremidad Inferior',
    camPos: [0.95, -0.95, 2.75],
    target: [0, -1.0, 0],
    groups: [
      { label: 'Fémur derecho', slug: 'right-femur' },
      { label: 'Glúteo mayor', slug: 'gluteus-maximus' },
      { label: 'Ganglios inguinales', slug: 'inguinal-lymph-nodes-r' }
    ]
  }
];

const SMART_LANDMARK_SLUGS = {
  esqueleto: ['frontal-bone', 'mandible', 'right-clavicle', 'manubrium-of-sternum', 'right-femur', 'sacrum'],
  musculos: ['pectoralis-major', 'biceps-brachii', 'rectus-abdominis', 'gluteus-maximus', 'diaphragm'],
  organos: ['ventricular-wall', 'left-frontal', 'FMA7394', 'liver', 'stomach', 'right-kidney'],
  venoso_linfatico: ['urinary-bladder', 'carotid-arteries', 'jugular-veins', 'inferior-vena-cava', 'thoracic-duct', 'thymus-gland']
};

class AtlasApp {
  constructor() {
    this.catalog = null;
    this.sceneMgr = null;
    this.loader = null;
    this.anim = new AnimationController();

    this.activeSystems = new Set(['esqueleto']);
    this.loadedModules = new Map(); // modelKey -> THREE.Group
    this.layerOpacity = { esqueleto: 1, musculos: 1, organos: 1, venoso_linfatico: 1 };
    this.xrayMode = false;
    this.sex = 'male';
    this.smartLabelsOn = false;
    this.isolatedMesh = null;
    this.selectedStructure = null;

    // Organ View state
    this.mode = 'body'; // 'body' | 'organ'
    this.currentOrganKey = null;
    this.organGroup = null;
    this.organAutoRotate = true;
    this.organLabelsVisible = true;
    this.activeHotspotId = null;

    // Quiz state
    this.quizQuestions = [];
    this.quizIdx = 0;
    this.quizCorrect = 0;

    // DOM pools for labels
    this.labelPool = [];
    this.hotspotPool = [];
  }

  async init() {
    initAmbientParticles(document.getElementById('bgParticlesCanvas'));
    this.sceneMgr = new SceneManager(
      document.getElementById('webglContainer'),
      (mesh) => this.handleMeshSelection(mesh)
    );

    this.setLoading(true, 'Cargando catálogo anatómico...');
    const res = await fetch('./assets/data/structures.json');
    this.catalog = await res.json();
    this.loader = new AnatomyModelLoader(this.catalog);

    this.populateSystemCounts();
    this.renderRegionsTab();
    this.bindUI();

    // Load initial skeleton and trigger scattered bones assembly animation
    await this.ensureSystemsLoaded(['esqueleto']);
    this.applyVisibilityAndSex();
    this.anim.playSkeletonAssembly(1900);
    this.setLoading(false);

    // Responsive initial drawer state on small mobile
    if (window.innerWidth < 768) {
      this.toggleExplorePanel(false);
    }

    this.startLoop();
  }

  setLoading(show, text = 'Cargando modelo 3D...') {
    const toast = document.getElementById('loadingToast');
    document.getElementById('loadingText').textContent = text;
    toast.classList.toggle('hidden', !show);
  }

  populateSystemCounts() {
    const counts = { esqueleto: 0, musculos: 0, organos: 0, venoso_linfatico: 0 };
    for (const s of this.catalog.structures) {
      if (counts[s.system] !== undefined) counts[s.system]++;
    }
    for (const [sys, cnt] of Object.entries(counts)) {
      const el = document.querySelector(`[data-count="${sys}"]`);
      if (el) el.textContent = cnt;
    }
    const totalEl = document.getElementById('totalCatalogCount');
    if (totalEl) totalEl.textContent = this.catalog.structures.length;
  }

  async ensureSystemsLoaded(systems) {
    const toLoad = [];
    for (const sys of systems) {
      for (const mk of SYSTEM_MODULES[sys] || []) {
        if (!this.loadedModules.has(mk)) toLoad.push({ sys, mk });
      }
    }
    if (!toLoad.length) return;

    this.setLoading(true, `Cargando ${toLoad.length} módulo(s) 3D bajo demanda...`);
    for (const { mk } of toLoad) {
      const group = await this.loader.loadBodyModule(mk);
      this.loadedModules.set(mk, group);
      this.sceneMgr.bodyRoot.add(group);
      this.anim.registerGroupMeshes(group);
    }
    this.refreshClickableList();
    this.setLoading(false);
  }

  refreshClickableList() {
    if (this.mode === 'organ' && this.organGroup) {
      const meshes = [];
      this.organGroup.traverse((c) => { if (c.isMesh) meshes.push(c); });
      this.sceneMgr.setClickableMeshes(meshes);
      return;
    }

    const meshes = [];
    for (const group of this.loadedModules.values()) {
      group.traverse((c) => { if (c.isMesh) meshes.push(c); });
    }
    this.sceneMgr.setClickableMeshes(meshes);
  }

  applyVisibilityAndSex() {
    let visibleCount = 0;

    for (const [sys, modKeys] of Object.entries(SYSTEM_MODULES)) {
      const isSysActive = this.activeSystems.has(sys);
      const opacity = this.layerOpacity[sys] ?? 1;
      const effOpacity = (sys === 'esqueleto' && this.xrayMode) ? Math.min(opacity, 0.28) : opacity;

      for (const mk of modKeys) {
        const group = this.loadedModules.get(mk);
        if (!group) continue;

        group.visible = isSysActive && effOpacity > 0.02;
        if (!group.visible) continue;

        group.traverse((mesh) => {
          if (!mesh.isMesh) return;
          const st = mesh.userData.structure;
          let sexOk = true;
          if (st?.sex === 'female' && this.sex !== 'female') sexOk = false;
          if (st?.sex === 'male' && this.sex !== 'male') sexOk = false;

          const isolateOk = !this.isolatedMesh || this.isolatedMesh === mesh;
          mesh.visible = sexOk && isolateOk;

          if (mesh.visible) {
            visibleCount++;
            const isTransparent = effOpacity < 0.99;
            mesh.material.transparent = isTransparent;
            mesh.material.opacity = effOpacity;
            mesh.material.depthWrite = !isTransparent;
          }
        });
      }
    }

    // Subtle anatomical pelvic proportion cue for Male vs Female on hip bones
    const skel = this.loadedModules.get('skeleton');
    if (skel) {
      skel.traverse((m) => {
        if (!m.isMesh) return;
        if (m.userData.meshName === 'right-hip-bone' || m.userData.meshName === 'left-hip-bone') {
          m.scale.x = this.sex === 'female' ? 1.07 : 1.0;
        }
      });
    }

    document.getElementById('visibleCountValue').textContent = visibleCount;
    document.getElementById('pieceCountText').textContent = visibleCount;

    // Sync system list active states
    document.querySelectorAll('.system-item').forEach((li) => {
      li.classList.toggle('active', this.activeSystems.has(li.dataset.system));
    });
    const allActive = Object.keys(SYSTEM_MODULES).every((s) => this.activeSystems.has(s));
    document.getElementById('btnAllSystems').classList.toggle('active', allActive);
  }

  handleMeshSelection(mesh) {
    this.sceneMgr.highlightMesh(mesh);
    const st = mesh.userData.structure;
    if (!st) return;

    if (this.mode === 'organ') {
      const prof = this.catalog.organProfiles[this.currentOrganKey];
      const hs = prof?.hotspots.find((h) => h.meshName === st.meshName);
      if (hs) {
        this.showHotspotTooltip(hs);
      } else {
        this.showHotspotTooltip({
          title: st.name,
          description: st.description,
          color: 'blue'
        });
      }
      return;
    }

    this.selectedStructure = { structure: st, mesh };
    this.showStructureInfo(st);
  }

  showStructureInfo(st) {
    const panel = document.getElementById('structureInfoPanel');
    document.getElementById('infoSystemPill').textContent = SYSTEM_LABELS[st.system] || st.system;
    document.getElementById('infoTitle').textContent = st.name;
    document.getElementById('infoScientific').textContent = st.scientificName;
    document.getElementById('infoDescription').textContent = st.description;
    document.getElementById('infoFunction').textContent = st.function;
    document.getElementById('infoLocation').textContent = st.location;
    document.getElementById('infoSize').textContent = st.size;
    document.getElementById('infoWeight').textContent = st.weight;
    document.getElementById('infoBlood').textContent = st.bloodSupply;
    document.getElementById('infoTissue').textContent = st.tissue;

    const noteBox = document.getElementById('infoNoteBox');
    noteBox.classList.add('hidden');

    const organBtn = document.getElementById('btnOpenDedicatedOrgan');
    if (['heart', 'brain', 'lungs'].includes(st.modelKey)) {
      organBtn.classList.remove('hidden');
      organBtn.onclick = () => this.openOrganView(st.modelKey);
    } else {
      organBtn.classList.add('hidden');
    }

    panel.classList.remove('hidden');
  }

  async focusStructureBySlug(slug) {
    const st = this.catalog.structures.find((s) => s.slug === slug || s.meshName === slug);
    if (!st) return;

    if (!this.activeSystems.has(st.system)) {
      this.activeSystems.add(st.system);
      await this.ensureSystemsLoaded([st.system]);
      this.applyVisibilityAndSex();
    }

    const group = this.loadedModules.get(st.modelKey);
    let targetMesh = null;
    group?.traverse((c) => {
      if (c.isMesh && c.userData.meshName === st.meshName) targetMesh = c;
    });

    if (targetMesh) {
      this.sceneMgr.highlightMesh(targetMesh);
      this.sceneMgr.focusMesh(targetMesh, 2.5);
      this.selectedStructure = { structure: st, mesh: targetMesh };
      this.showStructureInfo(st);
    }
  }

  async openOrganView(organKey) {
    const profile = this.catalog.organProfiles[organKey];
    if (!profile) return;

    this.mode = 'organ';
    this.currentOrganKey = organKey;
    this.activeHotspotId = null;
    this.clearOverlayLabels();

    this.setLoading(true, `Cargando modelo 3D de ${profile.title}...`);
    this.organGroup = await this.loader.loadStandaloneOrgan(organKey);

    // Swap stage roots
    this.sceneMgr.bodyRoot.visible = false;
    this.sceneMgr.floorDisc.visible = false;
    this.sceneMgr.floorRing.visible = false;
    this.sceneMgr.organRoot.clear();
    this.sceneMgr.organRoot.add(this.organGroup);
    this.sceneMgr.organRoot.visible = true;

    // UI visibility
    document.getElementById('appHeader').classList.add('hidden');
    document.getElementById('explorePanel').classList.add('hidden');
    document.getElementById('mobileExploreToggle').classList.add('hidden');
    document.getElementById('structureInfoPanel').classList.add('hidden');
    document.getElementById('bodyBottomBar').classList.add('hidden');
    document.getElementById('organViewOverlay').classList.remove('hidden');
    document.getElementById('hotspotTooltip').classList.add('hidden');

    // Fill organ card
    document.getElementById('organCardTitle').textContent = profile.title;
    document.getElementById('organCardSci').textContent = profile.scientificName;
    document.getElementById('organCardFn').textContent = profile.function;
    document.getElementById('organCardLoc').textContent = profile.location;
    document.getElementById('organCardSize').textContent = profile.size;
    document.getElementById('organCardWeight').textContent = profile.weight;
    document.getElementById('organCardBlood').textContent = profile.bloodSupply;
    document.getElementById('organCardTissue').textContent = profile.tissue;
    document.getElementById('organCardNote').textContent = profile.note;

    this.refreshClickableList();
    this.resetOrganCamera();
    this.sceneMgr.controls.autoRotate = this.organAutoRotate;
    this.sceneMgr.controls.autoRotateSpeed = 1.4;
    this.setLoading(false);
  }

  closeOrganView() {
    this.mode = 'body';
    this.currentOrganKey = null;
    this.sceneMgr.controls.autoRotate = false;
    this.sceneMgr.organRoot.visible = false;
    this.sceneMgr.bodyRoot.visible = true;
    this.sceneMgr.floorDisc.visible = true;
    this.sceneMgr.floorRing.visible = true;

    document.getElementById('organViewOverlay').classList.add('hidden');
    document.getElementById('appHeader').classList.remove('hidden');
    document.getElementById('explorePanel').classList.remove('hidden');
    document.getElementById('mobileExploreToggle').classList.remove('hidden');
    document.getElementById('bodyBottomBar').classList.remove('hidden');

    this.refreshClickableList();
    this.sceneMgr.setPerspective('front');
    this.clearOverlayLabels();
  }

  resetOrganCamera() {
    const isMobile = window.innerWidth < 1024;
    this.sceneMgr.flyTo(
      new THREE.Vector3(0, isMobile ? 0.1 : 0.2, isMobile ? 3.9 : 3.2),
      new THREE.Vector3(isMobile ? 0 : 0.35, isMobile ? -0.25 : 0, 0),
      500
    );
  }

  showHotspotTooltip(hs) {
    const tt = document.getElementById('hotspotTooltip');
    document.getElementById('tooltipTitle').textContent = hs.title;
    document.getElementById('tooltipDesc').textContent = hs.description;
    const dot = document.getElementById('tooltipDot');
    dot.style.background = hs.color === 'yellow' ? 'var(--amber)' : 'var(--blue-bright)';
    tt.classList.remove('hidden');
  }

  renderRegionsTab() {
    const container = document.getElementById('regionList');
    container.innerHTML = '';

    for (const reg of REGION_PRESETS) {
      const count = this.catalog.structures.filter((s) => s.region === reg.id).length;
      const card = document.createElement('div');
      card.className = 'region-card';

      const hdr = document.createElement('button');
      hdr.type = 'button';
      hdr.className = 'region-header-btn';
      hdr.innerHTML = `
        <span class="region-title-wrap"><span>${reg.icon}</span> <span>${reg.name}</span></span>
        <span class="sys-count">${count}</span>
      `;
      hdr.addEventListener('click', () => {
        this.sceneMgr.flyTo(new THREE.Vector3(...reg.camPos), new THREE.Vector3(...reg.target), 650);
      });

      const chips = document.createElement('div');
      chips.className = 'region-groups';
      for (const g of reg.groups) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'region-chip';
        chip.textContent = g.label;
        chip.addEventListener('click', () => {
          if (g.organ) {
            this.openOrganView(g.organ);
          } else if (g.slug) {
            this.focusStructureBySlug(g.slug);
          }
        });
        chips.appendChild(chip);
      }

      card.appendChild(hdr);
      card.appendChild(chips);
      container.appendChild(card);
    }
  }

  toggleExplorePanel(forceState) {
    const panel = document.getElementById('explorePanel');
    const willOpen = forceState !== undefined ? forceState : panel.classList.contains('collapsed');
    panel.classList.toggle('collapsed', !willOpen);
    document.getElementById('mobileExploreToggle').setAttribute('aria-expanded', String(willOpen));
  }

  bindUI() {
    // Explore drawer collapse/open
    document.getElementById('btnCollapseExplore').addEventListener('click', () => this.toggleExplorePanel(false));
    document.getElementById('mobileExploreToggle').addEventListener('click', () => this.toggleExplorePanel());

    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      });
    });

    // Search
    const searchInput = document.getElementById('searchInput');
    const searchResults = document.getElementById('searchResults');
    const clearBtn = document.getElementById('clearSearchBtn');

    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      clearBtn.classList.toggle('hidden', !q);
      if (!q) {
        searchResults.classList.add('hidden');
        searchResults.innerHTML = '';
        return;
      }
      const matches = this.catalog.structures
        .filter((s) =>
          s.name.toLowerCase().includes(q) ||
          s.scientificName.toLowerCase().includes(q) ||
          s.slug.toLowerCase().includes(q)
        )
        .slice(0, 14);

      searchResults.innerHTML = '';
      if (!matches.length) {
        searchResults.innerHTML = `<div style="padding:8px;font-size:.8rem;color:var(--text-muted)">Sin coincidencias para "${searchInput.value}"</div>`;
      } else {
        for (const m of matches) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'search-result-item';
          item.innerHTML = `
            <div>
              <div class="search-result-title">${m.name}</div>
              <div class="search-result-sub">${m.scientificName}</div>
            </div>
            <span class="search-result-sys">${m.system.replace('_', ' ')}</span>
          `;
          item.addEventListener('click', () => {
            searchResults.classList.add('hidden');
            this.focusStructureBySlug(m.slug);
            if (window.innerWidth < 1024) this.toggleExplorePanel(false);
          });
          searchResults.appendChild(item);
        }
      }
      searchResults.classList.remove('hidden');
    });

    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearBtn.classList.add('hidden');
      searchResults.classList.add('hidden');
    });

    // Organ 3D circular thumbnails
    document.querySelectorAll('[data-open-organ]').forEach((btn) => {
      btn.addEventListener('click', () => this.openOrganView(btn.dataset.openOrgan));
    });

    // System toggles
    document.querySelectorAll('.system-item').forEach((li) => {
      li.querySelector('.system-toggle-btn').addEventListener('click', async () => {
        const sys = li.dataset.system;
        if (this.activeSystems.has(sys)) {
          if (this.activeSystems.size === 1) return; // keep at least 1 visible
          this.activeSystems.delete(sys);
        } else {
          this.activeSystems.add(sys);
          await this.ensureSystemsLoaded([sys]);
        }
        this.applyVisibilityAndSex();
      });
    });

    // All systems
    document.getElementById('btnAllSystems').addEventListener('click', async () => {
      const all = Object.keys(SYSTEM_MODULES);
      all.forEach((s) => this.activeSystems.add(s));
      await this.ensureSystemsLoaded(all);
      this.applyVisibilityAndSex();
    });

    // Replay skeleton assembly
    document.getElementById('btnReplayAssemble').addEventListener('click', () => {
      document.getElementById('explodeSlider').value = 0;
      document.getElementById('explodePercent').textContent = '0%';
      this.anim.playSkeletonAssembly(1900);
    });

    // Layer opacity sliders & X-ray
    document.querySelectorAll('[data-layer-opacity]').forEach((slider) => {
      slider.addEventListener('input', async () => {
        const sys = slider.dataset.layerOpacity;
        const val = Number(slider.value);
        document.getElementById(`opacityVal-${sys}`).textContent = `${val}%`;
        this.layerOpacity[sys] = val / 100;
        if (val > 0 && !this.activeSystems.has(sys)) {
          this.activeSystems.add(sys);
          await this.ensureSystemsLoaded([sys]);
        }
        this.applyVisibilityAndSex();
      });
    });

    document.getElementById('btnXrayMode').addEventListener('click', (e) => {
      this.xrayMode = !this.xrayMode;
      e.currentTarget.classList.toggle('active', this.xrayMode);
      this.applyVisibilityAndSex();
    });

    // Bottom bar perspectives
    document.querySelectorAll('.persp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.persp-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.sceneMgr.setPerspective(btn.dataset.view);
      });
    });

    // Sex selector
    document.querySelectorAll('.sex-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        document.querySelectorAll('.sex-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.sex = btn.dataset.sex;
        if (this.sex === 'female' && this.activeSystems.has('organos')) {
          await this.ensureSystemsLoaded(['organos']);
        }
        this.applyVisibilityAndSex();
      });
    });

    // Explode controls
    const explodeSlider = document.getElementById('explodeSlider');
    const explodePercent = document.getElementById('explodePercent');
    const setExplode = (pct) => {
      explodeSlider.value = pct;
      explodePercent.textContent = `${pct}%`;
      this.anim.setTargetExplode(pct / 100);
    };

    explodeSlider.addEventListener('input', () => setExplode(Number(explodeSlider.value)));
    document.getElementById('btnSeparateStructures').addEventListener('click', () => {
      const next = Number(explodeSlider.value) > 10 ? 0 : 68;
      setExplode(next);
    });
    document.getElementById('btnReassemble').addEventListener('click', () => setExplode(0));

    // Smart labels toggle
    document.getElementById('btnSmartLabels').addEventListener('click', (e) => {
      this.smartLabelsOn = !this.smartLabelsOn;
      e.currentTarget.classList.toggle('active', this.smartLabelsOn);
      if (!this.smartLabelsOn) this.clearOverlayLabels();
    });

    // Structure info actions
    document.getElementById('closeInfoPanel').addEventListener('click', () => {
      document.getElementById('structureInfoPanel').classList.add('hidden');
      this.sceneMgr.highlightMesh(null);
    });
    document.getElementById('btnFocusSelected').addEventListener('click', () => {
      if (this.selectedStructure?.mesh) this.sceneMgr.focusMesh(this.selectedStructure.mesh, 2.2);
    });
    document.getElementById('btnIsolateSelected').addEventListener('click', () => {
      if (!this.selectedStructure?.mesh) return;
      this.isolatedMesh = this.isolatedMesh === this.selectedStructure.mesh ? null : this.selectedStructure.mesh;
      this.applyVisibilityAndSex();
    });

    // Organ View topbar buttons
    document.getElementById('btnBackToBody').addEventListener('click', () => this.closeOrganView());
    document.getElementById('btnCloseOrganView').addEventListener('click', () => this.closeOrganView());
    document.getElementById('btnOrganResetView').addEventListener('click', () => this.resetOrganCamera());
    document.getElementById('btnOrganAutoRotate').addEventListener('click', (e) => {
      this.organAutoRotate = !this.organAutoRotate;
      this.sceneMgr.controls.autoRotate = this.organAutoRotate;
      e.currentTarget.classList.toggle('active', this.organAutoRotate);
    });
    document.getElementById('btnOrganToggleLabels').addEventListener('click', (e) => {
      this.organLabelsVisible = !this.organLabelsVisible;
      e.currentTarget.textContent = this.organLabelsVisible ? '🏷️ Ocultar etiquetas' : '🏷️ Mostrar etiquetas';
      if (!this.organLabelsVisible) this.clearOverlayLabels();
    });
    document.getElementById('closeTooltipBtn').addEventListener('click', () => {
      document.getElementById('hotspotTooltip').classList.add('hidden');
    });

    // Learn Mode Modal
    document.getElementById('btnLearnMode').addEventListener('click', () => this.startQuiz());
    document.getElementById('closeLearnModal').addEventListener('click', () => {
      document.getElementById('learnModal').classList.add('hidden');
    });

    // Rate Modal
    document.getElementById('btnOrganRate').addEventListener('click', () => {
      document.getElementById('rateModal').classList.remove('hidden');
    });
    document.getElementById('closeRateModal').addEventListener('click', () => {
      document.getElementById('rateModal').classList.add('hidden');
    });
    document.querySelectorAll('.star-btn').forEach((star) => {
      star.addEventListener('click', () => {
        const val = Number(star.dataset.star);
        document.querySelectorAll('.star-btn').forEach((s) => s.classList.toggle('lit', Number(s.dataset.star) <= val));
        localStorage.setItem(`atlas_rate_${this.currentOrganKey || 'body'}`, String(val));
        document.getElementById('rateThankYou').textContent = `¡Gracias! Calificaste con ${val}/5 estrellas.`;
      });
    });
  }

  startQuiz() {
    const pool = this.catalog.structures.filter((s) =>
      ['heart', 'brain', 'lungs', 'liver', 'kidneys', 'stomach', 'bladder'].includes(s.modelKey) ||
      ['frontal-bone', 'mandible', 'right-femur', 'pectoralis-major', 'diaphragm', 'biceps-brachii', 'carotid-arteries'].includes(s.slug)
    );
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    this.quizQuestions = shuffled.slice(0, 5).map((target) => {
      const distractors = pool
        .filter((p) => p.id !== target.id)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      const options = [target, ...distractors].sort(() => Math.random() - 0.5);
      return { target, options };
    });
    this.quizIdx = 0;
    this.quizCorrect = 0;
    this.renderQuizQuestion();
    document.getElementById('learnModal').classList.remove('hidden');
  }

  renderQuizQuestion() {
    const q = this.quizQuestions[this.quizIdx];
    if (!q) {
      document.getElementById('quizQuestion').textContent = `¡Completaste el desafío! Puntuación final: ${this.quizCorrect} de ${this.quizQuestions.length}.`;
      document.getElementById('quizOptions').innerHTML = '';
      document.getElementById('quizFeedback').classList.add('hidden');
      document.getElementById('btnQuizNext').classList.add('hidden');
      return;
    }

    document.getElementById('quizProgress').textContent = `Pregunta ${this.quizIdx + 1} de ${this.quizQuestions.length}`;
    document.getElementById('quizScore').textContent = `Aciertos: ${this.quizCorrect}`;
    document.getElementById('quizQuestion').textContent = `¿Qué estructura anatómica cumple esta función?: "${q.target.function}"`;

    const optsEl = document.getElementById('quizOptions');
    optsEl.innerHTML = '';
    const fb = document.getElementById('quizFeedback');
    fb.classList.add('hidden');
    const nextBtn = document.getElementById('btnQuizNext');
    nextBtn.classList.add('hidden');

    document.getElementById('btnQuizHighlight').onclick = () => {
      document.getElementById('learnModal').classList.add('hidden');
      this.focusStructureBySlug(q.target.slug);
    };

    for (const opt of q.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-opt-btn';
      btn.textContent = `${opt.name} (${opt.scientificName})`;
      btn.addEventListener('click', () => {
        optsEl.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        const isCorrect = opt.id === q.target.id;
        btn.classList.add(isCorrect ? 'correct' : 'wrong');
        if (isCorrect) this.quizCorrect++;
        document.getElementById('quizScore').textContent = `Aciertos: ${this.quizCorrect}`;
        fb.textContent = isCorrect
          ? `¡Correcto! ${q.target.name} se ubica en: ${q.target.location}.`
          : `La respuesta correcta es ${q.target.name}: ${q.target.description}`;
        fb.classList.remove('hidden');
        nextBtn.classList.remove('hidden');
        nextBtn.onclick = () => {
          this.quizIdx++;
          this.renderQuizQuestion();
        };
      });
      optsEl.appendChild(btn);
    }
  }

  clearOverlayLabels() {
    const overlay = document.getElementById('labelsOverlay');
    overlay.innerHTML = '';
    this.labelPool.length = 0;
    this.hotspotPool.length = 0;
  }

  updateOverlayProjections() {
    const overlay = document.getElementById('labelsOverlay');
    const w = window.innerWidth;
    const h = window.innerHeight;

    if (this.mode === 'organ' && this.organGroup) {
      if (!this.organLabelsVisible) return;
      const profile = this.catalog.organProfiles[this.currentOrganKey];
      if (!profile) return;

      const hotspots = profile.hotspots;
      while (this.hotspotPool.length < hotspots.length) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'organ-hotspot';
        const tag = document.createElement('span');
        tag.className = 'organ-hotspot-tag';
        btn.appendChild(tag);
        overlay.appendChild(btn);
        this.hotspotPool.push(btn);
      }
      for (let i = hotspots.length; i < this.hotspotPool.length; i++) {
        this.hotspotPool[i].style.display = 'none';
      }

      hotspots.forEach((hs, idx) => {
        const el = this.hotspotPool[idx];
        el.className = `organ-hotspot ${hs.color}${this.activeHotspotId === hs.id ? ' active' : ''}`;
        el.firstChild.textContent = hs.title.split(' (')[0];
        el.onclick = () => {
          this.activeHotspotId = hs.id;
          this.showHotspotTooltip(hs);
          const mesh = this.organGroup.getObjectByName(hs.meshName);
          if (mesh) this.sceneMgr.highlightMesh(mesh);
        };

        const targetMesh = this.organGroup.getObjectByName(hs.meshName);
        const pos = this.anim.projectMeshToScreen(targetMesh, this.sceneMgr.camera, w, h);
        if (!pos) {
          el.style.display = 'none';
        } else {
          el.style.display = 'grid';
          el.style.left = `${pos.x}px`;
          el.style.top = `${pos.y}px`;
        }
      });
      return;
    }

    // Body View floating labels (show when Smart Labels ON, or automatically highlight key venous/lymphatic labels)
    const shouldShowBodyLabels = this.smartLabelsOn || this.activeSystems.has('venoso_linfatico');
    if (!shouldShowBodyLabels) {
      if (overlay.childElementCount > 0) this.clearOverlayLabels();
      return;
    }

    const targets = [];
    const systemsForLabels = this.smartLabelsOn
      ? [...this.activeSystems]
      : ['venoso_linfatico'];

    for (const sys of systemsForLabels) {
      if (!this.activeSystems.has(sys)) continue;
      for (const slug of SMART_LANDMARK_SLUGS[sys] || []) {
        const st = this.catalog.structures.find((s) => s.slug === slug);
        if (!st) continue;
        const grp = this.loadedModules.get(st.modelKey);
        const mesh = grp?.getObjectByName(st.meshName);
        if (mesh && mesh.visible) targets.push({ st, mesh });
      }
    }

    while (this.labelPool.length < targets.length) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'floating-label';
      overlay.appendChild(btn);
      this.labelPool.push(btn);
    }
    for (let i = targets.length; i < this.labelPool.length; i++) {
      this.labelPool[i].style.display = 'none';
    }

    targets.forEach((item, idx) => {
      const el = this.labelPool[idx];
      const pos = this.anim.projectMeshToScreen(item.mesh, this.sceneMgr.camera, w, h);
      if (!pos) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'block';
      el.textContent = item.st.name.split(' (')[0];
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;
      el.onclick = () => this.focusStructureBySlug(item.st.slug);
    });
  }

  startLoop() {
    const tick = (now) => {
      this.anim.update(now, this.currentOrganKey, this.organGroup);
      this.sceneMgr.update(now);
      this.updateOverlayProjections();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

window.__atlasLoaded = true;

window.addEventListener('DOMContentLoaded', () => {
  const app = new AtlasApp();
  app.init().catch((err) => {
    console.error('Error inicializando Atlas del Cuerpo Humano:', err);
    const toast = document.getElementById('loadingToast');
    const txt = document.getElementById('loadingText');
    if (toast && txt) {
      txt.textContent = `Error al iniciar el Atlas 3D: ${err.message || err}`;
      toast.classList.remove('hidden');
    }
  });
});
