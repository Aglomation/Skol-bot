import { RefreshLbsBreaks } from "../../features/breaks.js";
import { HOUR_MS } from "../../utils/duration.js";

const repeating: Repeating = {
	data: { time: HOUR_MS, immediate: true },
	execute: () => RefreshLbsBreaks(),
};

export default repeating;
