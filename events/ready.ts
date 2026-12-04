import type { Client, TextChannel } from "discord.js";
import { Events } from "discord.js";
import { SweepTempChannels } from "../utils/tempVoice.js";

const PRIVATE_LOG_CHANNEL_ID = "1499149296203993169";

export default {
	name: Events.ClientReady,
	once: true,
	async execute(client: Client) {
		console.log(`Logged in as ${client.user?.tag}!`);
		await SweepTempChannels(client);
		const channel = await client.channels.fetch(PRIVATE_LOG_CHANNEL_ID) as TextChannel;
		if (channel) {
			await channel.send("hi i booted :3");
		}
	},
};
