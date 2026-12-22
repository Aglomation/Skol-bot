import type { Client } from "discord.js";
import { Events } from "discord.js";
import { ImportOldInvites, LoadInvites } from "../features/invites.js";
import { AnnounceStartup } from "../features/startup.js";
import { SweepTempChannels } from "../features/tempVoice.js";
import { SafeError } from "../utils/errorText.js";

export default {
	name: Events.ClientReady,
	once: true,
	async execute(client: Client) {
		console.log(`Logged in as ${client.user?.tag}!`);
		await LoadInvites(client);
		for (const guild of client.guilds.cache.values()) {
			// not awaited, discord can take a while to get the member search ready
			ImportOldInvites(guild).catch((error) => console.warn(`Could not import who invited the members of ${guild.name}:`, SafeError(error)));
		}
		await SweepTempChannels(client);
		await AnnounceStartup(client);
	},
};
