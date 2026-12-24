import { readdir } from "node:fs/promises";
import type { Client } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { DiscordTime } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendToChannel } from "../utils/logChannel.js";

const CACHE_DIR = "./cache";

type LastRun = { running: boolean; startedAt: number; stoppedAt?: number };
const runStore = CreateJsonStore<LastRun | null>(`${CACHE_DIR}/lastRun.json`, () => null);

export async function MarkStopped(): Promise<void> {
	const run = await runStore.Get();
	await runStore.Save({ running: false, startedAt: run?.startedAt ?? Date.now(), stoppedAt: Date.now() });
}

function StartupEmbed(last: LastRun | null, cacheFiles: number, commit: string | null): EmbedBuilder {
	const lastStop = !last
		? "⚠️ Nothing saved from last time"
		: last.running
			? "⚠️ Not clean, it crashed or was killed"
			: `✅ Clean, ${DiscordTime(last.stoppedAt ?? last.startedAt, "R")}`;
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
	await runStore.Save({ running: true, startedAt: Date.now() });

	const files = await readdir(CACHE_DIR).catch(() => [] as string[]);
	const cacheFiles = files.filter((file) => file.endsWith(".json") && file !== "lastRun.json").length;
	// set by coolify
	const commit = process.env.SOURCE_COMMIT?.slice(0, 7) || null;
	const embed = StartupEmbed(last, cacheFiles, commit);

	for (const guild of client.guilds.cache.values()) {
		const channelId = await GetServerConfig(guild.id, "logChannel").catch(() => null);
		if (channelId) await SendToChannel(client, channelId, { embeds: [embed] });
	}
}
