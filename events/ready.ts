import type { Client, TextChannel } from "discord.js";
import { Events } from "discord.js";
import { SweepTempChannels } from "../utils/tempVoice.js";

export default {
	name: Events.ClientReady,
	once: true,
	async execute(client: Client) {
		console.log(`Logged in as ${client.user?.tag}!`);
		await SweepTempChannels(client);
		const channel = await client.channels.fetch("1499149296203993169") as TextChannel;
		if (channel) {
			await channel.send("hi i booted :3");
		}
		
	},
};
