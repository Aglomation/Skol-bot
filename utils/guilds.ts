import type { Client, Guild } from "discord.js";
import { SafeError } from "./errorText.js";

export async function ForEachGuild(client: Client, run: (guild: Guild) => Promise<unknown>): Promise<void> {
	const failed: string[] = [];
	for (const guild of client.guilds.cache.values()) {
		try {
			await run(guild);
		} catch (error) {
			console.error(`It failed in ${guild.name} (${guild.id}):`, SafeError(error));
			failed.push(guild.name);
		}
	}
	// thrown so /admin status shows it
	if (failed.length > 0) throw new Error(`Failed in ${failed.join(", ")}`);
}
