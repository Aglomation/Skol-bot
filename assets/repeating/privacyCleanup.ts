import type { Client } from "discord.js";
import { CleanUpLeftMembers } from "../../features/privacy.js";

// once a night: the data of members that left while the bot was offline, and emails kept for a ban that has ended
const repeating: Repeating = {
	data: {
		immediate: false,
		repeating: true,
		time: null,
		clockTime: "04:00",
	},
	async execute(client: Client) {
		for (const guild of client.guilds.cache.values()) {
			await CleanUpLeftMembers(guild);
		}
	},
};

export default repeating;
