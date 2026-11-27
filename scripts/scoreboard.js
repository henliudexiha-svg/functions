import { world } from "@minecraft/server";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {Entity | string} ScoreParticipant */

/** @param {ScoreParticipant} participant @param {string} objective */
export function readScore(participant, objective) {
  return world.scoreboard.getObjective(objective)?.getScore(participant);
}

/** @param {ScoreParticipant} participant @param {string} objective */
export function score(participant, objective) {
  return readScore(participant, objective) ?? 0;
}

/** @param {Entity} entity @param {string} objective @param {number} value */
export function setScore(entity, objective, value) {
  world.scoreboard.getObjective(objective)?.setScore(entity, Math.max(-2147483648, Math.min(2147483647, value)));
}
