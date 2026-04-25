import * as THREE from "three";

const canvas = document.querySelector("#game");
const scoreEl = document.querySelector("#score");
const livesEl = document.querySelector("#lives");
const waveEl = document.querySelector("#wave");
const positionEl = document.querySelector("#position");
const upgradePointsEl = document.querySelector("#upgradePoints");
const fireRateLevelEl = document.querySelector("#fireRateLevel");
const damageLevelEl = document.querySelector("#damageLevel");
const speedLevelEl = document.querySelector("#speedLevel");
const lifeLevelEl = document.querySelector("#lifeLevel");
const upgradeButtons = document.querySelectorAll("[data-upgrade]");
const upgradeToastEl = document.querySelector("#upgradeToast");
const bossBarEl = document.querySelector("#bossBar");
const bossNameEl = document.querySelector("#bossName");
const bossHealthEl = document.querySelector("#bossHealth");
const statusEl = document.querySelector("#status");
const startButton = document.querySelector("#startButton");
const fireButton = document.querySelector("#fireButton");
const crosshairEl = document.querySelector(".crosshair");
const controlButtons = document.querySelectorAll("[data-key]");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x08120e);
scene.fog = new THREE.Fog(0x08120e, 36, 125);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 260);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3(0, 0, -20);
const shotDirection = new THREE.Vector3(0, 0.15, -1).normalize();
const previousProjectilePosition = new THREE.Vector3();
const keys = new Set();
const controlKeys = new Set();
const tapMoves = new Map();
const projectiles = [];
const ufos = [];
const explosions = [];
let audioContext;
let upgradeToastTimer;

const ufoTypes = {
  scout: { name: "Scout", color: 0x89f7ff, scale: 0.82, health: 1, speed: 9.5, score: 90, points: 1 },
  fighter: { name: "Fighter", color: 0x66e7ff, scale: 1, health: 2, speed: 6.2, score: 130, points: 1 },
  tank: { name: "Tank", color: 0xff9d42, scale: 1.28, health: 4, speed: 3.7, score: 220, points: 2 },
  boss: { name: "Boss Mothership", color: 0xff4fd8, scale: 2.35, health: 18, speed: 2.1, score: 1200, points: 5 },
};

const state = {
  playing: false,
  score: 0,
  lives: 3,
  wave: 1,
  fireCooldown: 0,
  spawnTimer: 0,
  ufoTargetCount: 5,
  upgradePoints: 0,
  maxLives: 3,
  upgrades: {
    fireRate: 1,
    damage: 1,
    speed: 1,
    life: 1,
  },
};

const tank = new THREE.Group();
const turretPivot = new THREE.Group();
const muzzle = new THREE.Object3D();
const tankVelocity = new THREE.Vector3();
const movementBounds = {
  x: 28,
  zMin: -36,
  zMax: 18,
};

setupLighting();
setupWorld();
setupTank();
spawnWave();
updateHud();

window.addEventListener("resize", resize);
const movementCodes = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowLeft",
  "ArrowDown",
  "ArrowRight",
  "Space",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
]);
const upgradeHotkeys = {
  Digit1: "fireRate",
  Digit2: "damage",
  Digit3: "speed",
  Digit4: "life",
};

document.addEventListener("keydown", (event) => {
  if (movementCodes.has(event.code)) event.preventDefault();
  unlockAudio();
  if (upgradeHotkeys[event.code]) {
    buyUpgrade(upgradeHotkeys[event.code]);
    return;
  }
  keys.add(event.code);
  if (!event.repeat) nudgeTank(event.code);
  if (event.code === "Space") fire();
});
document.addEventListener("keyup", (event) => {
  if (movementCodes.has(event.code)) event.preventDefault();
  keys.delete(event.code);
});
canvas.addEventListener("pointermove", aim);
canvas.addEventListener("pointerdown", (event) => {
  unlockAudio();
  canvas.focus();
  aim(event);
  if (state.playing) fire();
});
startButton.addEventListener("click", startGame);
for (const button of upgradeButtons) {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    unlockAudio();
    buyUpgrade(button.dataset.upgrade);
  });
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
}
fireButton.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  unlockAudio();
  canvas.focus();
  fire();
});

for (const button of controlButtons) {
  const key = button.dataset.key;
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    unlockAudio();
    canvas.focus();
    button.setPointerCapture(event.pointerId);
    queueMove(key);
    button.classList.add("is-active");
  });
  button.addEventListener("click", (event) => {
    event.preventDefault();
    unlockAudio();
    canvas.focus();
    queueMove(key);
    nudgeTank(key);
  });
  button.addEventListener("pointerup", (event) => {
    event.preventDefault();
    controlKeys.delete(key);
    button.classList.remove("is-active");
  });
  button.addEventListener("pointercancel", () => {
    controlKeys.delete(key);
    button.classList.remove("is-active");
  });
  button.addEventListener("lostpointercapture", () => {
    controlKeys.delete(key);
    button.classList.remove("is-active");
  });
}

renderer.setAnimationLoop(tick);

function setupLighting() {
  const hemi = new THREE.HemisphereLight(0xbfe7ff, 0x213018, 1.1);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(26, 38, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60;
  sun.shadow.camera.bottom = -60;
  scene.add(sun);

  const rim = new THREE.PointLight(0x5fe4ff, 2.4, 78);
  rim.position.set(-28, 16, -34);
  scene.add(rim);
}

function setupWorld() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180, 80, 80),
    new THREE.MeshStandardMaterial({ color: 0x243923, roughness: 0.92, metalness: 0.02 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(180, 36, 0x79a56f, 0x355336);
  grid.material.opacity = 0.28;
  grid.material.transparent = true;
  scene.add(grid);

  for (let i = 0; i < 42; i += 1) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(THREE.MathUtils.randFloat(0.35, 1.2), 0),
      new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.26, 0.18, THREE.MathUtils.randFloat(0.25, 0.42)) }),
    );
    rock.position.set(THREE.MathUtils.randFloatSpread(150), 0.22, THREE.MathUtils.randFloatSpread(150));
    if (rock.position.length() < 15) rock.position.multiplyScalar(2.5);
    rock.scale.y = THREE.MathUtils.randFloat(0.35, 0.9);
    rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }
}

function setupTank() {
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x476b37, roughness: 0.62, metalness: 0.22 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x162015, roughness: 0.8, metalness: 0.12 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x72806a, roughness: 0.45, metalness: 0.44 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(5.3, 1.15, 7), bodyMat);
  base.position.y = 1.02;
  base.castShadow = true;
  tank.add(base);

  const leftTrack = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.82, 7.7), darkMat);
  leftTrack.position.set(-3.15, 0.62, 0);
  leftTrack.castShadow = true;
  tank.add(leftTrack);

  const rightTrack = leftTrack.clone();
  rightTrack.position.x = 3.15;
  tank.add(rightTrack);

  const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.2, 1.15, 18), bodyMat);
  turret.rotation.y = Math.PI / 8;
  turret.position.y = 1.78;
  turret.castShadow = true;
  turretPivot.add(turret);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 5.6, 16), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 1.82, -3.55);
  barrel.castShadow = true;
  turretPivot.add(barrel);

  muzzle.position.set(0, 1.82, -6.55);
  turretPivot.add(muzzle);
  tank.add(turretPivot);
  scene.add(tank);
}

function spawnWave() {
  if (state.wave % 5 === 0) {
    spawnUfo(0, "boss");
    return;
  }

  state.ufoTargetCount = 4 + state.wave * 2;
  for (let i = 0; i < state.ufoTargetCount; i += 1) {
    spawnUfo(i, pickUfoType(i));
  }
}

function pickUfoType(index) {
  if (state.wave === 1) return "scout";
  if (state.wave === 2 && index % 2 === 0) return "scout";
  if (state.wave >= 3 && index % 5 === 0) return "tank";
  if (index % 3 === 0) return "scout";
  return "fighter";
}

function spawnUfo(index = 0, typeKey = "fighter") {
  const type = ufoTypes[typeKey];
  const ufo = new THREE.Group();
  const saucerMat = new THREE.MeshStandardMaterial({
    color: 0x9aa6b2,
    roughness: 0.28,
    metalness: 0.72,
    emissive: 0x10253f,
    emissiveIntensity: 0.25,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: type.color,
    roughness: 0.18,
    metalness: 0.2,
    emissive: type.color,
    emissiveIntensity: 1.2,
  });

  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.7, 32, 12), saucerMat);
  hull.scale.y = 0.28;
  hull.castShadow = true;
  ufo.add(hull);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.82, 24, 12), glowMat);
  dome.scale.y = 0.55;
  dome.position.y = 0.34;
  dome.castShadow = true;
  ufo.add(dome);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.09, 10, 48), glowMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.08;
  ufo.add(ring);

  const angle = (index / Math.max(1, state.ufoTargetCount)) * Math.PI * 2 + Math.random();
  const radius = THREE.MathUtils.randFloat(36, 62);
  ufo.position.set(Math.sin(angle) * radius, THREE.MathUtils.randFloat(8, 18), Math.cos(angle) * radius);
  ufo.scale.setScalar(type.scale);
  ufo.userData = {
    typeKey,
    name: type.name,
    health: type.health + Math.floor(state.wave / 4),
    maxHealth: type.health + Math.floor(state.wave / 4),
    speed: type.speed + state.wave * 0.28,
    score: type.score,
    points: type.points,
    bob: Math.random() * Math.PI * 2,
  };
  if (typeKey === "boss") {
    ufo.position.set(0, 16, -52);
    ufo.userData.health = type.health + state.wave * 3;
    ufo.userData.maxHealth = ufo.userData.health;
    ufo.userData.speed = type.speed + state.wave * 0.12;
  }
  scene.add(ufo);
  ufos.push(ufo);
  updateBossBar();
}

function startGame() {
  unlockAudio();
  state.playing = true;
  state.score = 0;
  state.maxLives = 3;
  state.lives = state.maxLives;
  state.wave = 1;
  state.upgradePoints = 0;
  state.upgrades = {
    fireRate: 1,
    damage: 1,
    speed: 1,
    life: 1,
  };
  clearActors();
  tank.position.set(0, 0, 0);
  spawnWave();
  updateHud();
  statusEl.classList.add("hidden");
  document.body.classList.add("is-playing");
  canvas.focus();
}

function clearActors() {
  [...projectiles, ...ufos, ...explosions].forEach((actor) => scene.remove(actor));
  projectiles.length = 0;
  ufos.length = 0;
  explosions.length = 0;
  updateBossBar();
}

function aim(event) {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  crosshairEl.style.left = `${event.clientX}px`;
  crosshairEl.style.top = `${event.clientY}px`;
  raycaster.setFromCamera(pointer, camera);
  raycaster.ray.intersectPlane(aimPlane, aimPoint);
  shotDirection.copy(raycaster.ray.direction).normalize();
}

function tick() {
  const delta = Math.min(clock.getDelta(), 0.035);
  if (state.playing) {
    state.fireCooldown = Math.max(0, state.fireCooldown - delta);
    updateTank(delta);
    updateProjectiles(delta);
    updateUfos(delta);
    updateExplosions(delta);
    checkWave();
  }
  updateCamera(delta);
  renderer.render(scene, camera);
}

function updateTank(delta) {
  clearExpiredTapMoves();
  const input = new THREE.Vector3(
    Number(isPressed("KeyD") || isPressed("ArrowRight")) - Number(isPressed("KeyA") || isPressed("ArrowLeft")),
    0,
    Number(isPressed("KeyS") || isPressed("ArrowDown")) - Number(isPressed("KeyW") || isPressed("ArrowUp")),
  );

  if (input.lengthSq() > 0) input.normalize();
  const movementSpeed = 22 + state.upgrades.speed * 4;
  tankVelocity.lerp(input.multiplyScalar(movementSpeed), 1 - Math.exp(-delta * 10));
  tank.position.addScaledVector(tankVelocity, delta);
  clampTankPosition();
  updatePositionHud();

  if (tankVelocity.lengthSq() > 0.2) {
    const targetYaw = Math.atan2(tankVelocity.x, tankVelocity.z);
    tank.rotation.y = lerpAngle(tank.rotation.y, targetYaw, 1 - Math.exp(-delta * 8));
  }

  const localAim = aimPoint.clone();
  tank.worldToLocal(localAim);
  turretPivot.rotation.y = Math.atan2(-localAim.x, -localAim.z);
}

function isPressed(code) {
  return keys.has(code) || controlKeys.has(code) || tapMoves.has(code);
}

function queueMove(code) {
  controlKeys.add(code);
  tapMoves.set(code, performance.now() + 620);
}

function nudgeTank(code) {
  if (!state.playing) return;

  const nudge = new THREE.Vector3(
    Number(code === "KeyD" || code === "ArrowRight") - Number(code === "KeyA" || code === "ArrowLeft"),
    0,
    Number(code === "KeyS" || code === "ArrowDown") - Number(code === "KeyW" || code === "ArrowUp"),
  );

  if (nudge.lengthSq() === 0) return;
  nudge.normalize().multiplyScalar(2.4);
  tank.position.add(nudge);
  clampTankPosition();
  updatePositionHud();
}

function clampTankPosition() {
  tank.position.x = THREE.MathUtils.clamp(tank.position.x, -movementBounds.x, movementBounds.x);
  tank.position.z = THREE.MathUtils.clamp(tank.position.z, movementBounds.zMin, movementBounds.zMax);
}

function clearExpiredTapMoves() {
  const now = performance.now();
  for (const [code, expiresAt] of tapMoves) {
    if (expiresAt <= now) tapMoves.delete(code);
  }
}

function updateCamera(delta) {
  const cameraTarget = new THREE.Vector3(0, 24, 31);
  camera.position.lerp(cameraTarget, 1 - Math.exp(-delta * 2.2));
  camera.lookAt(0, 1.2, -12);
}

function fire() {
  if (!state.playing || state.fireCooldown > 0) return;
  state.fireCooldown = Math.max(0.08, 0.3 - state.upgrades.fireRate * 0.045);
  playFireSound();

  const target = selectAimTarget();
  const bullet = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 14, 14),
    new THREE.MeshStandardMaterial({ color: 0xfff0a3, emissive: 0xffaa00, emissiveIntensity: 1.9 }),
  );
  muzzle.getWorldPosition(bullet.position);
  const direction = target ? target.position.clone().sub(bullet.position).normalize() : shotDirection.clone();
  bullet.userData.velocity = direction.multiplyScalar(96);
  bullet.userData.life = 2.1;
  bullet.userData.target = target;
  bullet.userData.damage = state.upgrades.damage;
  scene.add(bullet);
  projectiles.push(bullet);
}

function selectAimTarget() {
  raycaster.setFromCamera(pointer, camera);

  let bestTarget = null;
  let bestScore = Infinity;
  const projected = new THREE.Vector3();

  for (const ufo of ufos) {
    projected.copy(ufo.position).project(camera);
    if (projected.z < -1 || projected.z > 1) continue;

    const screenDistance = Math.hypot(projected.x - pointer.x, projected.y - pointer.y);
    const rayDistance = raycaster.ray.distanceToPoint(ufo.position);
    const score = screenDistance + rayDistance * 0.018;

    if (score < bestScore) {
      bestScore = score;
      bestTarget = ufo;
    }
  }

  return bestScore < 0.75 ? bestTarget : null;
}

function updateProjectiles(delta) {
  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = projectiles[i];
    previousProjectilePosition.copy(projectile.position);

    if (projectile.userData.target && ufos.includes(projectile.userData.target)) {
      const guidedDirection = projectile.userData.target.position.clone().sub(projectile.position).normalize();
      projectile.userData.velocity.lerp(guidedDirection.multiplyScalar(96), 1 - Math.exp(-delta * 7));
    }

    projectile.position.addScaledVector(projectile.userData.velocity, delta);
    projectile.userData.life -= delta;

    for (let j = ufos.length - 1; j >= 0; j -= 1) {
      const ufo = ufos[j];
      const directHit = projectile.position.distanceToSquared(ufo.position) < 11.6;
      const sweepHit = distancePointToSegmentSquared(ufo.position, previousProjectilePosition, projectile.position) < 9.6;

      if (directHit || sweepHit) {
        ufo.userData.health -= projectile.userData.damage;
        playHitSound();
        spawnExplosion(projectile.position, 0xffd166);
        removeActor(projectiles, projectile);
        updateBossBar();
        if (ufo.userData.health <= 0) {
          state.score += ufo.userData.score;
          state.upgradePoints += ufo.userData.points;
          spawnExplosion(ufo.position, 0x62e7ff);
          removeActor(ufos, ufo);
          updateHud();
          updateBossBar();
        }
        break;
      }
    }

    if (projectile.userData.life <= 0 || projectile.position.length() > 180) {
      removeActor(projectiles, projectile);
    }
  }
}

function distancePointToSegmentSquared(point, start, end) {
  const segment = end.clone().sub(start);
  const lengthSquared = segment.lengthSq();
  if (lengthSquared === 0) return point.distanceToSquared(start);

  const t = THREE.MathUtils.clamp(point.clone().sub(start).dot(segment) / lengthSquared, 0, 1);
  return point.distanceToSquared(start.clone().add(segment.multiplyScalar(t)));
}

function updateUfos(delta) {
  for (let i = ufos.length - 1; i >= 0; i -= 1) {
    const ufo = ufos[i];
    const towardTank = tank.position.clone().sub(ufo.position);
    towardTank.y = 0;
    if (towardTank.lengthSq() > 0.01) {
      towardTank.normalize();
      ufo.position.addScaledVector(towardTank, ufo.userData.speed * delta);
    }
    ufo.userData.bob += delta * 3;
    ufo.position.y += Math.sin(ufo.userData.bob) * delta * 0.9;
    ufo.rotation.y += delta * 2.6;

    if (ufo.position.distanceTo(tank.position) < 4.4) {
      state.lives -= 1;
      playCrashSound();
      spawnExplosion(ufo.position, 0xff6b35);
      removeActor(ufos, ufo);
      updateHud();
      updateBossBar();
      if (state.lives <= 0) endGame();
    }
  }
}

function updateExplosions(delta) {
  for (let i = explosions.length - 1; i >= 0; i -= 1) {
    const explosion = explosions[i];
    explosion.userData.life -= delta;
    explosion.scale.addScalar(delta * 5);
    explosion.material.opacity = Math.max(0, explosion.userData.life / 0.45);
    if (explosion.userData.life <= 0) removeActor(explosions, explosion);
  }
}

function spawnExplosion(position, color) {
  const burst = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }),
  );
  burst.position.copy(position);
  burst.userData.life = 0.45;
  scene.add(burst);
  explosions.push(burst);
}

function checkWave() {
  if (ufos.length === 0) {
    state.wave += 1;
    updateHud();
    spawnWave();
  }
}

function endGame() {
  state.playing = false;
  document.body.classList.remove("is-playing");
  updateHud();
  statusEl.classList.remove("hidden");
  statusEl.querySelector("h1").textContent = "任務結束";
  statusEl.querySelector("p").textContent = `最終分數 ${state.score}。按下開始作戰重新挑戰。`;
}

function removeActor(collection, actor) {
  scene.remove(actor);
  const index = collection.indexOf(actor);
  if (index !== -1) collection.splice(index, 1);
}

function updateHud() {
  scoreEl.textContent = String(state.score);
  livesEl.textContent = String(state.lives);
  waveEl.textContent = String(state.wave);
  upgradePointsEl.textContent = String(state.upgradePoints);
  fireRateLevelEl.textContent = String(state.upgrades.fireRate);
  damageLevelEl.textContent = String(state.upgrades.damage);
  speedLevelEl.textContent = String(state.upgrades.speed);
  lifeLevelEl.textContent = String(state.upgrades.life);
  for (const button of upgradeButtons) {
    button.classList.toggle("can-upgrade", state.upgradePoints > 0 && state.playing);
  }
  updatePositionHud();
  updateBossBar();
}

function updatePositionHud() {
  positionEl.textContent = `${Math.round(tank.position.x)}, ${Math.round(tank.position.z)}`;
}

function buyUpgrade(type) {
  if (!state.playing || state.upgradePoints <= 0 || !state.upgrades[type]) {
    showUpgradeToast("需要升級點");
    return;
  }

  state.upgradePoints -= 1;
  state.upgrades[type] += 1;

  if (type === "life") {
    state.maxLives += 1;
    state.lives = Math.min(state.maxLives, state.lives + 1);
  }

  playUpgradeSound();
  updateHud();
  showUpgradeToast(`${getUpgradeName(type)} 升到 Lv.${state.upgrades[type]}`);
  canvas.focus();
}

function getUpgradeName(type) {
  const names = {
    fireRate: "射速",
    damage: "傷害",
    speed: "速度",
    life: "生命",
  };
  return names[type] || "能力";
}

function showUpgradeToast(message) {
  upgradeToastEl.textContent = message;
  upgradeToastEl.classList.add("is-visible");
  clearTimeout(upgradeToastTimer);
  upgradeToastTimer = setTimeout(() => {
    upgradeToastEl.classList.remove("is-visible");
  }, 900);
}

function updateBossBar() {
  const boss = ufos.find((ufo) => ufo.userData.typeKey === "boss");
  if (!boss || !state.playing) {
    bossBarEl.classList.remove("is-visible");
    return;
  }

  bossBarEl.classList.add("is-visible");
  bossNameEl.textContent = `${boss.userData.name} - Wave ${state.wave}`;
  const ratio = THREE.MathUtils.clamp(boss.userData.health / boss.userData.maxHealth, 0, 1);
  bossHealthEl.style.width = `${ratio * 100}%`;
}

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function lerpAngle(from, to, amount) {
  const wrappedDelta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + wrappedDelta * amount;
}

function unlockAudio() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }

  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
}

function playFireSound() {
  if (!audioContext) return;

  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = "square";
  oscillator.frequency.setValueAtTime(110, now);
  oscillator.frequency.exponentialRampToValueAtTime(52, now + 0.11);
  gain.gain.setValueAtTime(0.13, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.13);
}

function playHitSound() {
  if (!audioContext) return;

  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const toneGain = audioContext.createGain();
  const noiseGain = audioContext.createGain();
  const noise = audioContext.createBufferSource();

  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(440, now);
  oscillator.frequency.exponentialRampToValueAtTime(88, now + 0.22);
  toneGain.gain.setValueAtTime(0.18, now);
  toneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

  const buffer = audioContext.createBuffer(1, audioContext.sampleRate * 0.16, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }
  noise.buffer = buffer;
  noiseGain.gain.setValueAtTime(0.2, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

  oscillator.connect(toneGain);
  noise.connect(noiseGain);
  toneGain.connect(audioContext.destination);
  noiseGain.connect(audioContext.destination);
  oscillator.start(now);
  noise.start(now);
  oscillator.stop(now + 0.25);
  noise.stop(now + 0.17);
}

function playCrashSound() {
  if (!audioContext) return;

  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = "triangle";
  oscillator.frequency.setValueAtTime(72, now);
  oscillator.frequency.exponentialRampToValueAtTime(28, now + 0.35);
  gain.gain.setValueAtTime(0.2, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.4);
}

function playUpgradeSound() {
  if (!audioContext) return;

  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(330, now);
  oscillator.frequency.exponentialRampToValueAtTime(880, now + 0.16);
  gain.gain.setValueAtTime(0.14, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.2);
}
