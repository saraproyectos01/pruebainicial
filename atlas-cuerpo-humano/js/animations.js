import * as THREE from 'three';

/**
 * Handles initial dispersed-bone skeleton assembly, 0-100% exploded view interpolation,
 * physiological organ micro-motion, and 3D-to-2D label projection.
 */
export class AnimationController {
  constructor() {
    this.explodeAmount = 0; // 0..1
    this.targetExplode = 0;
    this.explodeEntries = new Map(); // mesh.uuid -> { mesh, origLocalPos, localExplodeVec, scatterVec }
    this.assemblyAnim = null;
    this.tempVec = new THREE.Vector3();
  }

  /**
   * Registers all meshes inside a loaded module group for explosion & assembly animations.
   */
  registerGroupMeshes(group) {
    group.updateMatrixWorld(true);
    const parentScale = group.scale.x || 1;

    group.traverse((child) => {
      if (!child.isMesh || this.explodeEntries.has(child.uuid)) return;
      const box = new THREE.Box3().setFromObject(child);
      const center = box.getCenter(new THREE.Vector3());

      // Radial + lateral anatomical fan-out vector in world space
      const radial = new THREE.Vector3(center.x * 1.45, (center.y - 0.05) * 0.48, center.z * 1.65);
      if (radial.length() < 0.12) {
        radial.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, 0.55);
      } else {
        radial.normalize().multiplyScalar(0.65 + Math.min(0.85, center.length() * 0.45));
      }

      // Random 3D cloud vector for initial skeleton assembly
      const scatter = new THREE.Vector3(
        (Math.random() - 0.5) * 3.4,
        (Math.random() - 0.5) * 3.2,
        (Math.random() - 0.5) * 2.8
      );

      this.explodeEntries.set(child.uuid, {
        mesh: child,
        origLocalPos: child.position.clone(),
        localExplodeVec: radial.divideScalar(parentScale),
        localScatterVec: scatter.divideScalar(parentScale),
        stagger: Math.min(0.35, Math.max(0, (center.y + 2.0) / 12))
      });
    });
  }

  /**
   * Starts the initial animation where bones appear dispersed and assemble into the skeleton.
   */
  playSkeletonAssembly(durationMs = 1900) {
    this.targetExplode = 0;
    this.explodeAmount = 0;
    this.assemblyAnim = {
      startTime: performance.now(),
      duration: durationMs
    };
  }

  setTargetExplode(percent01) {
    this.assemblyAnim = null;
    this.targetExplode = Math.max(0, Math.min(1, percent01));
  }

  update(now, organKey = null, organGroup = null) {
    // 1. Initial skeleton assembly animation
    if (this.assemblyAnim) {
      const elapsed = now - this.assemblyAnim.startTime;
      const globalProgress = Math.min(1, elapsed / this.assemblyAnim.duration);

      for (const entry of this.explodeEntries.values()) {
        if (entry.mesh.userData.modelKey !== 'skeleton') continue;
        const localT = Math.max(0, Math.min(1, (globalProgress - entry.stagger * 0.45) / (1 - entry.stagger * 0.45)));
        const ease = 1 - Math.pow(1 - localT, 3);
        const inv = 1 - ease;
        entry.mesh.position.copy(entry.origLocalPos).addScaledVector(entry.localScatterVec, inv);
      }

      if (globalProgress >= 1) {
        this.assemblyAnim = null;
      }
      return;
    }

    // 2. Smoothly interpolate explosion slider
    if (Math.abs(this.explodeAmount - this.targetExplode) > 0.0008) {
      this.explodeAmount += (this.targetExplode - this.explodeAmount) * 0.14;
      for (const entry of this.explodeEntries.values()) {
        entry.mesh.position
          .copy(entry.origLocalPos)
          .addScaledVector(entry.localExplodeVec, this.explodeAmount);
      }
    } else if (this.explodeAmount !== this.targetExplode) {
      this.explodeAmount = this.targetExplode;
      for (const entry of this.explodeEntries.values()) {
        entry.mesh.position
          .copy(entry.origLocalPos)
          .addScaledVector(entry.localExplodeVec, this.explodeAmount);
      }
    }

    // 3. Subtle physiological motion when viewing dedicated organ
    if (organGroup && organGroup.visible && organKey) {
      const t = now * 0.001;
      if (organKey === 'heart') {
        // Realistic double-beat lub-dub pulse (~72 bpm)
        const beatPhase = (t * 1.2) % 1;
        const lub = Math.exp(-Math.pow((beatPhase - 0.15) * 14, 2)) * 0.026;
        const dub = Math.exp(-Math.pow((beatPhase - 0.34) * 16, 2)) * 0.015;
        const s = 1 + lub + dub;
        organGroup.children[0]?.scale.setScalar(s);
      } else if (organKey === 'lungs') {
        const breath = 1 + Math.sin(t * 1.45) * 0.022;
        if (organGroup.children[0]) {
          organGroup.children[0].scale.set(breath, 1 + (breath - 1) * 0.45, breath);
        }
      }
    }
  }

  /**
   * Projects a 3D mesh center into viewport 2D pixel coordinates in O(1) using cached geometry center.
   */
  projectMeshToScreen(mesh, camera, viewportW, viewportH) {
    if (!mesh) return null;
    if (mesh.geometry) {
      if (!mesh.userData._localCenter) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        mesh.userData._localCenter = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      }
      this.tempVec.copy(mesh.userData._localCenter).applyMatrix4(mesh.matrixWorld);
    } else {
      const box = new THREE.Box3().setFromObject(mesh);
      if (box.isEmpty()) return null;
      box.getCenter(this.tempVec);
    }

    this.tempVec.project(camera);
    if (this.tempVec.z > 1 || this.tempVec.z < -1) return null;

    const x = (this.tempVec.x * 0.5 + 0.5) * viewportW;
    const y = (-this.tempVec.y * 0.5 + 0.5) * viewportH;
    if (x < -40 || x > viewportW + 40 || y < -40 || y > viewportH + 40) return null;
    return { x, y };
  }
}
