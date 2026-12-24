import { RunLfgTick } from "../../features/lfg.js";

const repeating: Repeating = {
	data: { time: 30 * 1000 },
	execute: RunLfgTick,
};

export default repeating;
