import Defence from "./Defence.js";

// A blood extractor turns bodies into blood and flesh. It can drain three things (you choose which):
//   - familiars that have no work (they die),     - captives freed from a destroyed outpost,
//   - units of your own army that you sacrifice by hand in the Army pop-up.
// One extractor handles 1 body every round, and 1 more for every upgrade level. Change the numbers here to balance it.
export const YIELD = {
	familiar: { blood: 30, flesh: 20, name: "idle familiar" },
	captive:  { blood: 40, flesh: 25, name: "captive" },
};
export const bodiesPerRound = (level) => 1 + level;

export default class BloodExtractor extends Defence{
	constructor(name, description, imgsrc, cost, workersRequired, tileType){
		super(name, description, imgsrc, cost, workersRequired, tileType);
	}
}
