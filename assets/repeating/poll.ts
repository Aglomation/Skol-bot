import { RunPollTick } from "../../features/poll.js";

const repeating: Repeating = {
	data: { time: 15 * 1000, immediate: true },
	execute: RunPollTick,
};

export default repeating;
