import type { Client } from "discord.js";
import { RunPollTick } from "../../features/poll.js";

// ends the polls whose time is up, also when the bot starts so the ones that ended while it was off get their results
const repeating: Repeating = {
	data: {
		immediate: true,
		repeating: true,
		time: 15 * 1000,
		clockTime: null,
	},
	async execute(client: Client) {
		await RunPollTick(client);
	},
};

export default repeating;
