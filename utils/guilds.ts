import type { Client, Guild } from "discord.js";
import { GuildPremiumTier } from "discord.js";
import { SafeError } from "./errorText.js";

const UPLOAD_LIMIT_MB: Record<GuildPremiumTier, number> = {
	[GuildPremiumTier.None]: 10,
	[GuildPremiumTier.Tier1]: 10,
	[GuildPremiumTier.Tier2]: 50,
	[GuildPremiumTier.Tier3]: 100,
};

export const MaxFileSizeMb = (guild: Guild): number => UPLOAD_LIMIT_MB[guild.premiumTier];
export const MaxFileSize = (guild: Guild): number => MaxFileSizeMb(guild) * 1024 * 1024;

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
