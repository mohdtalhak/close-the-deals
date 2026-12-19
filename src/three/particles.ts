import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  rotVel: THREE.Vector3;
  scale: number;
  age: number;
  life: number;
  gravity: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 280;
const _dummy = new THREE.Object3D();

/**
 * Pooled GPU-friendly 3D particle system powered by InstancedMesh.
 * Supports gold coin/confetti bursts, shredder strips, crimson error shards, and gate sparks.
 */
export class ParticleSystem {
  public mesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private cursor = 0;

  // Expanding shockwave ring pool
  private rings: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    life: number;
    active: boolean;
    maxScale: number;
  }[] = [];

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BoxGeometry(0.18, 0.04, 0.26);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.55,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zeroColor = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        scale: 0,
        age: 0,
        life: 1,
        gravity: 9.8,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, zeroColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);

    // 4 pooled shockwave rings
    const ringGeo = new THREE.RingGeometry(0.45, 0.62, 32);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(ringGeo, rMat);
      rMesh.visible = false;
      scene.add(rMesh);
      this.rings.push({ mesh: rMesh, mat: rMat, age: 0, life: 0.55, active: false, maxScale: 4 });
    }
  }

  private spawnOne(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    scale: number,
    life: number,
    gravity: number,
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    p.active = true;
    p.pos.copy(origin);
    p.vel.copy(vel);
    p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    p.rotVel.set(
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14,
    );
    p.scale = scale;
    p.age = 0;
    p.life = life;
    p.gravity = gravity;
    p.color.setHex(colorHex);
    this.mesh.setColorAt(this.cursor === 0 ? MAX_PARTICLES - 1 : this.cursor - 1, p.color);
  }

  public spawnRing(origin: THREE.Vector3, colorHex: number, maxScale = 4.2, life = 0.5): void {
    const r = this.rings.find((x) => !x.active) ?? this.rings[0];
    r.active = true;
    r.age = 0;
    r.life = life;
    r.maxScale = maxScale;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = 0.85;
    r.mesh.position.set(origin.x, origin.y + 0.08, origin.z);
    r.mesh.scale.set(0.3, 0.3, 0.3);
    r.mesh.visible = true;
  }

  public burstWon(origin: THREE.Vector3, isGold: boolean): void {
    const colors = isGold
      ? [0xfbbf24, 0xfde047, 0xf59e0b, 0xffffff, 0x34d399]
      : [0x10b981, 0x34d399, 0xfbbf24, 0x38bdf8, 0xf8fafc];
    const count = isGold ? 46 : 30;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.4 + Math.random() * (isGold ? 5.6 : 4.2);
      const vy = 4.2 + Math.random() * (isGold ? 5.5 : 4.2);
      this.spawnOne(
        origin,
        new THREE.Vector3(Math.cos(angle) * speed, vy, Math.sin(angle) * speed),
        colors[i % colors.length],
        isGold ? 1.15 + Math.random() * 0.55 : 0.85 + Math.random() * 0.45,
        0.95 + Math.random() * 0.55,
        11.5,
      );
    }
    this.spawnRing(origin, isGold ? 0xfbbf24 : 0x10b981, isGold ? 5.2 : 3.8, 0.52);
  }

  public burstShred(origin: THREE.Vector3, wasGoodCard: boolean): void {
    const colors = wasGoodCard
      ? [0xf8fafc, 0xef4444, 0x94a3b8]
      : [0xfde047, 0x10b981, 0xf97316, 0xe2e8f0];
    const count = wasGoodCard ? 24 : 34;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 3.8;
      this.spawnOne(
        origin,
        new THREE.Vector3(Math.cos(angle) * speed, 2.2 + Math.random() * 3.6, Math.sin(angle) * speed),
        colors[i % colors.length],
        0.65 + Math.random() * 0.4,
        0.65 + Math.random() * 0.4,
        13.5,
      );
    }
    this.spawnRing(origin, wasGoodCard ? 0xef4444 : 0xfbbf24, 3.2, 0.4);
  }

  public burstError(origin: THREE.Vector3): void {
    const colors = [0xef4444, 0xf87171, 0x991b1b, 0xfca5a5];
    for (let i = 0; i < 30; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.6 + Math.random() * 4.8;
      this.spawnOne(
        origin,
        new THREE.Vector3(Math.cos(angle) * speed, 3.0 + Math.random() * 4.2, Math.sin(angle) * speed),
        colors[i % colors.length],
        1.0 + Math.random() * 0.45,
        0.8 + Math.random() * 0.4,
        12.5,
      );
    }
    this.spawnRing(origin, 0xef4444, 4.6, 0.48);
  }

  public burstSparks(origin: THREE.Vector3): void {
    const colors = [0xfde047, 0xf59e0b, 0xffffff];
    for (let i = 0; i < 14; i++) {
      const speed = 2.2 + Math.random() * 3.6;
      const angle = (Math.random() - 0.5) * Math.PI + Math.PI;
      this.spawnOne(
        origin,
        new THREE.Vector3(Math.cos(angle) * speed, 1.8 + Math.random() * 2.8, (Math.random() - 0.5) * 3.2),
        colors[i % colors.length],
        0.52 + Math.random() * 0.25,
        0.35 + Math.random() * 0.22,
        14.0,
      );
    }
  }

  public update(dt: number): void {
    let anyDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.addScaledVector(p.rotVel, dt);

      // Floor bounce
      if (p.pos.y < 0.28) {
        p.pos.y = 0.28;
        p.vel.y *= -0.35;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
      }

      const lifeT = p.age / p.life;
      const shrink = lifeT > 0.65 ? (1 - lifeT) / 0.35 : 1;
      const s = Math.max(0.001, p.scale * shrink);

      _dummy.position.copy(p.pos);
      _dummy.rotation.set(p.rot.x, p.rot.y, p.rot.z);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }

    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.life;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const scale = 0.35 + easeOut * r.maxScale;
      r.mesh.scale.set(scale, scale, scale);
      r.mat.opacity = (1 - t) * 0.78;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.rings.forEach((r, i) => {
      if (i === 0) r.mesh.geometry.dispose();
      r.mat.dispose();
    });
  }
}
