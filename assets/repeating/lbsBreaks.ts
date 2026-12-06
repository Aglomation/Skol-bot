import type { Client } from "discord.js";
import { RefreshLbsBreaks } from "../../features/breaks.js";

// reads the läsårstider of every LBS school for /lov, a city is only read again after a day
const repeating: Repeating = {
	data: {
		immediate: true,
		repeating: true,
		time: 60 * 60 * 1000,
		clockTime: null,
	},
	async execute(_client: Client) {
		await RefreshLbsBreaks();
	},
};

export default repeating;
