import { RunLockExpiry } from "../../features/channelLock.js";
import { MINUTE_MS } from "../../utils/duration.js";

const repeating: Repeating = {
	data: { time: MINUTE_MS, immediate: true },
	execute: RunLockExpiry,
};

export default repeating;
