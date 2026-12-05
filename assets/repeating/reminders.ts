import type { Client } from "discord.js";
import { RunReminderTick } from "../../features/reminders.js";

// sends the reminders that are due, it also runs when the bot starts so the ones that were due while it was off still arrive
const repeating: Repeating = {
	data: {
		immediate: true,
		repeating: true,
		time: 15 * 1000,
		clockTime: null,
	},
	async execute(client: Client) {
		await RunReminderTick(client);
	},
};

export default repeating;
