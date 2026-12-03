import { levelRequirement } from "./levels.mjs";

export default class HousePar {
    constructor(houseSize, xpRates, houseImages){
        this.houseImages = houseImages;
        this.houseSize = houseSize;
        this.xpRates = xpRates;
        this.xp = 0;        // influence: progress towards the next level
        this.level = 1;
        this.applyLevel(1);
    }

    // Influence needed to get from `level` to the next level (js/levels.mjs)
    levelRequirement(level){
        return levelRequirement(level);
    }

    // Sets everything that follows from the level (also used when loading a save).
    applyLevel(level){
        this.level = level;
        this.currentSize = Math.min(level - 1, this.houseSize.length - 1);
        this.currentHouse = this.houseSize[this.currentSize];
        this.xpNext = this.levelRequirement(level);
    }

    //Getters
    xpReturnDisplay(){
        return String(this.xp + "/" + this.xpNext);
    }

    getCurrentHouse(){
        return this.currentHouse = this.houseSize[this.currentSize];
    }

    //Add
    addXp(account){
        this.xp = this.xp + account.influence;
    }

    //Use
    useXp(ammount){
        this.xp = this.xp - ammount;
    }

    //Updates
    // Returns the new level when the player levels up, otherwise null.
    // influenceMultiplier: e.g. 1.25 while the Blood Temple's blessing is active.
    updateXP(account, influenceMultiplier = 1){
        this.xp = (this.xp + Math.round(account.influence * influenceMultiplier)) + 1;
        if (this.xp < this.xpNext) return null;

        this.xp = 0; // influence starts again from 0 at every new level
        this.applyLevel(this.level + 1);
        return this.level;
    }

    updateImage(){
        return String(this.houseImages[this.currentSize]);
    }


    // Returns the new level when the player levels up, otherwise null.
    updateTen(account, document, influenceMultiplier = 1){
        this.updateImage();
        return this.updateXP(account, influenceMultiplier);
    }
}