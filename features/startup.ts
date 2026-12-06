import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import type { Client } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { DiscordTime } from "../utils/format.js";

// A hello in the log channels when the bot starts, so you can see a redeploy worked
// It also says if the cache was kept and if the bot stopped cleanly last time

const CACHE_DIR = "./cache";
const RUN_FILE = `${CACHE_DIR}/lastRun.json`;

// running is true while the bot is on, a clean stop sets it to false
type LastRun = { running: boolean; startedAt: number; stoppedAt?: number };

async function WriteRun(run: LastRun): Promise<void> {
	await mkdir(CACHE_DIR, { recursive: true });
	await writeFile(`${RUN_FILE}.tmp`, JSON.stringify(run));
	await rename(`${RUN_FILE}.tmp`, RUN_FILE);
}

async function ReadRun(): Promise<LastRun | null> {
	try {
		return JSON.parse(await readFile(RUN_FILE, "utf-8")) as LastRun;
	} catch {
		return null;
	}
}

/** Remembers that the bot stopped cleanly, call it when it gets SIGTERM */
export async function MarkStopped(): Promise<void> {
	const run = await ReadRun();
	await WriteRun({ running: false, startedAt: run?.startedAt ?? Date.now(), stoppedAt: Date.now() }).catch(() => null);
}

/** The embed for the log channels, from how the last run ended */
export function StartupEmbed(last: LastRun | null, cacheFiles: number, commit: string | null): EmbedBuilder {
	const lastStop = !last
		? "⚠️ Nothing saved from last time"
		: last.running
			? "⚠️ Not clean, it crashed or was killed"
			: `✅ Clean, ${DiscordTime(last.stoppedAt ?? last.startedAt, "R")}`;
	const cache = !last ? `⚠️ ${cacheFiles} files, check the volume if this isn't the first start` : `✅ Kept, ${cacheFiles} files`;
	const allGood = !!last && !last.running;

	const embed = new EmbedBuilder()
		.setColor(allGood ? COLORS.success : COLORS.warning)
		.setTitle("👋 Hi, I'm back online")
		.addFields({ name: "⏹️ Last stop", value: lastStop, inline: true }, { name: "📦 Cache", value: cache, inline: true });
	if (commit) embed.setFooter({ text: `Version ${commit}` });
	return embed;
}

/** Says hi in every log channel, and remembers that the bot is running now */
export async function AnnounceStartup(client: Client): Promise<void> {
	const last = await ReadRun();
	await WriteRun({ running: true, startedAt: Date.now() }).catch((error) => console.error("Could not save lastRun.json:", error));

	const files = await readdir(CACHE_DIR).catch(() => [] as string[]);
	const cacheFiles = files.filter((file) => file.endsWith(".json") && file !== "lastRun.json").length;
	// coolify can give the commit as SOURCE_COMMIT, without it there is just no version line
	const commit = process.env.SOURCE_COMMIT?.slice(0, 7) || null;
	const embed = StartupEmbed(last, cacheFiles, commit);

	for (const guild of client.guilds.cache.values()) {
		const channelId = await GetServerConfig(guild.id, "logChannel").catch(() => null);
		const channel = channelId ? client.channels.cache.get(channelId) : null;
		if (!channel?.isTextBased() || !("send" in channel)) continue;
		await channel.send({ embeds: [embed] }).catch((error) => console.error(`Could not say hi in the log channel of ${guild.id}:`, error));
	}
}
