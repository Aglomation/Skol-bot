import type { Client } from "discord.js";
import { RunPollTick } from "../../features/poll.js";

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
