import { RunGiveawayTick } from "../../features/giveaway.js";

const repeating: Repeating = {
	data: { time: 15 * 1000, immediate: true },
	execute: RunGiveawayTick,
};

export default repeating;
