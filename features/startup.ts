import { readdir } from "node:fs/promises";
import type { Client } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { DiscordTime } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendToChannel } from "../utils/logChannel.js";

const CACHE_DIR = "./cache";

type LastRun = { running: true } | { running: false; stoppedAt: number };
const runStore = CreateJsonStore<LastRun | null>(`${CACHE_DIR}/lastRun.json`, () => null);

export const MarkStopped = (): Promise<void> => runStore.Save({ running: false, stoppedAt: Date.now() });

function StartupEmbed(last: LastRun | null, cacheFiles: number, commit: string | undefined): EmbedBuilder {
	const lastStop = !last
		? "⚠️ Nothing saved from last time"
		: last.running
			? "⚠️ Not clean, it crashed or was killed"
			: `✅ Clean, ${DiscordTime(last.stoppedAt, "R")}`;
	const cache = !last ? `⚠️ ${cacheFiles} files, check the volume if this isn't the first start` : `✅ Kept, ${cacheFiles} files`;
	const allGood = !!last && !last.running;

	const embed = new EmbedBuilder()
		.setColor(allGood ? COLORS.success : COLORS.warning)
		.setTitle("Back online")
		.addFields({ name: "Last stop", value: lastStop, inline: true }, { name: "Cache", value: cache, inline: true });
	if (commit) embed.setFooter({ text: `Version ${commit}` });
	return embed;
}

export async function AnnounceStartup(client: Client): Promise<void> {
	const last = await runStore.Get();
	await runStore.Save({ running: true });

	const files = await readdir(CACHE_DIR);
	const cacheFiles = files.filter((file) => file.endsWith(".json") && file !== "lastRun.json").length;
	// set by coolify
	const commit = process.env.SOURCE_COMMIT?.slice(0, 7);
	const embed = StartupEmbed(last, cacheFiles, commit);

	for (const guild of client.guilds.cache.values()) {
		const channelId = await GetServerConfig(guild.id, "logChannel");
		if (channelId) await SendToChannel(client, channelId, { embeds: [embed] });
	}
}
