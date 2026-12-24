import type { TextChannel, VoiceChannel } from "discord.js";
import { MINUTE_MS } from "./duration.js";
import { Attempt } from "./errorText.js";
import { DiscordTime } from "./format.js";
import { RateLimit } from "./rateLimit.js";

// discord's own limit, a third rename would wait for minutes without an answer
const renames = RateLimit(10 * MINUTE_MS, 2);

export async function RenameChannel(channel: TextChannel | VoiceChannel, name: string, reason?: string): Promise<Problem | null> {
	if (channel.name === name) return "It already has that name.";

	const freeAt = renames.FreeAt(channel.id);
	if (freeAt !== null) return `Discord only allows 2 renames every 10 minutes, try again ${DiscordTime(freeAt, "R")}.`;

	const problem = await Attempt("rename it", channel.setName(name, reason));
	if (!problem) renames.Use(channel.id);
	return problem;
}
