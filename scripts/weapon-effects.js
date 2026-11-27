/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector */

const CAMERA_SHAKES = {
  spirit: "camerashake add @a[r=30] 0.2 0.1 positional",
  flintlock: "camerashake add @s 0.3 0.2 positional",
  sabre: "camerashake add @s 0.2 0.1 positional",
};

/** @param {Player} player @param {"spirit" | "flintlock" | "sabre"} skill @param {Vector} direction */
export function playWeaponEffects(player, skill, direction) {
  const dimension = player.dimension;
  const location = player.location;
  try {
    player.runCommand(CAMERA_SHAKES[skill]);
  } catch {
    // 镜头演出依赖命令权限，技能已释放。
  }

  if (skill !== "sabre") {
    const listeners = skill === "spirit" ? [player] : dimension.getPlayers({ location, maxDistance: 30 });
    for (const listener of listeners) {
      listener.playSound("mob.zombie.woodbreak", { location, volume: 9, pitch: 7 });
    }
    return;
  }

  for (const listener of dimension.getPlayers({ location, maxDistance: 50 })) {
    listener.playSound("mob.snowgolem.hurt", { location, volume: 1, pitch: 4 });
  }
  try {
    // Gold 的 sweep 可以由配套资源包提供。
    player.runCommand("playsound sweep @a[r=6] ~ ~ ~ 1 1 0");
  } catch {
    // 原版挥击伴音仍可播放。
  }

  const origin = { x: location.x, y: location.y + 1, z: location.z };
  const radius = 3;
  for (let degrees = -45; degrees <= 45; degrees += 15) {
    const angle = degrees * Math.PI / 180;
    const arcDirection = {
      x: direction.x * Math.cos(angle) - direction.z * Math.sin(angle),
      y: direction.y,
      z: direction.x * Math.sin(angle) + direction.z * Math.cos(angle),
    };
    const position = {
      x: origin.x + arcDirection.x * radius,
      y: origin.y + arcDirection.y * radius,
      z: origin.z + arcDirection.z * radius,
    };
    if (!dimension.isChunkLoaded(position) || dimension.getBlockFromRay(origin, arcDirection, { maxDistance: radius })) continue;
    dimension.spawnParticle("minecraft:basic_crit_particle", position);
  }
}
