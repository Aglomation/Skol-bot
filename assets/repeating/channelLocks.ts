import type { Client } from "discord.js";
import { RunLockExpiry } from "../../features/channelLock.js";

// opens the /mod lock locks whose time is up, also when the bot starts for the ones that ran out while it was off
const repeating: Repeating = {
	data: {
		immediate: true,
		repeating: true,
		time: 60 * 1000,
		clockTime: null,
	},
	async execute(client: Client) {
		await RunLockExpiry(client);
	},
};

export default repeating;
