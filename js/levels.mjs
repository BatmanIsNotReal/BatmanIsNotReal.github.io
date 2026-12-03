// How much influence each level takes. Pure numbers, used by the house, the war and the wiki.
//   Levels 1 to 4 are quick, so that level 5 (where the raids, the mansion and the strongholds begin) is reached in about 2 hours.
//   From level 5 every level needs 35% more than the one before.
export const EARLY_GAPS = [250, 1000, 4000, 15000]; // 1 to 2, 2 to 3, 3 to 4, 4 to 5
export const LEVEL_5_GAP = 300000;                   // 5 to 6
export const LATE_GROWTH = 1.35;

// Influence needed to get from `level` to the next level
export function levelRequirement(level) {
	if (level < 1) return EARLY_GAPS[0];
	if (level <= EARLY_GAPS.length) return EARLY_GAPS[level - 1];
	return Math.round(LEVEL_5_GAP * Math.pow(LATE_GROWTH, level - 5));
}

// What destroying an outpost of average strength is worth: this share of the level's requirement
export const OUTPOST_XP_SHARE = 0.008;
