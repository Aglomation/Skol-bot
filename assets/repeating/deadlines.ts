import type { Client } from "discord.js";
import { RunDeadlineTick } from "../../features/deadlines.js";

// the DMs before deadlines, also when the bot starts for the ones that came up while it was off
const repeating: Repeating = {
	data: {
		immediate: true,
		repeating: true,
		time: 60 * 1000,
		clockTime: null,
	},
	async execute(client: Client) {
		await RunDeadlineTick(client);
	},
};

export default repeating;
