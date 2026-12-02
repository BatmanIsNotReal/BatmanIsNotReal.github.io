import Defence from "./Defence.js";

// A crypt: where your army lives. Units can only be trained while there is room for them in your crypts.
// It makes nothing by itself; its room grows with its upgrade level.
export default class Crypt extends Defence{
	constructor(name, description, imgsrc, cost, workersRequired, tileType){
		super(name, description, imgsrc, cost, workersRequired, tileType);
	}
}
