import { CheckPolisen } from "../../features/polisen.js";
import { MINUTE_MS } from "../../utils/duration.js";

const repeating: Repeating = {
	data: { time: MINUTE_MS, immediate: true },
	execute: CheckPolisen,
};

export default repeating;
