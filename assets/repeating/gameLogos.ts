import { RefreshGameLogos } from "../../features/gameLogos.js";
import { DAY_MS } from "../../utils/duration.js";

const repeating: Repeating = {
	data: { time: DAY_MS, immediate: true },
	execute: RefreshGameLogos,
};

export default repeating;
