import { RunDeadlineTick } from "../../features/deadlines.js";
import { MINUTE_MS } from "../../utils/duration.js";

const repeating: Repeating = {
	data: { time: MINUTE_MS, immediate: true },
	execute: RunDeadlineTick,
};

export default repeating;
