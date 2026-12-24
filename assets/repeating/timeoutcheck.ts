import type { Guild } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { DAY_MS, HOUR_MS } from "../../utils/duration.js";
import { SafeError } from "../../utils/errorText.js";
import { ForEachGuild } from "../../utils/guilds.js";
import type { ModProfile } from "../../utils/moderationManager.js";
import { GetActiveMute, GetModProfiles, TimeoutLength } from "../../utils/moderationManager.js";

// discord only allows 28 days at a time, so a longer mute is renewed before the timeout runs out
const REFRESH_WHEN_LEFT_MS = 7 * DAY_MS;

async function RefreshTimeout(guild: Guild, profile: ModProfile): Promise<void> {
	const mute = GetActiveMute(profile);
	if (!mute) return;

	const member = await guild.members.fetch(profile.userId).catch(() => null);
	if (!member) return;

	// no timeout means a moderator took it off in discord, that is not undone here
	const discordEnds = member.communicationDisabledUntilTimestamp ?? 0;
	if (discordEnds <= Date.now()) return;

	const muteEnds = mute.action.until ?? Infinity;
	if (discordEnds >= muteEnds || discordEnds - Date.now() > REFRESH_WHEN_LEFT_MS) return;

	const endsText = Number.isFinite(muteEnds) ? new Date(muteEnds).toISOString() : "never";
	console.log(`Refreshing the timeout of ${member.user.username} (mute ends: ${endsText})`);
	await member
		.timeout(TimeoutLength(mute.action.until), `Refreshing timeout, Expires at: ${endsText}`)
		.catch((error) => console.error(`Failed to refresh timeout for ${member.user.username}:`, SafeError(error)));
}

async function RefreshTimeouts(guild: Guild): Promise<void> {
	if (!guild.members.me?.permissions.has(PermissionFlagsBits.ModerateMembers)) return;

	for (const profile of await GetModProfiles(guild.id, ["mute"])) await RefreshTimeout(guild, profile);
}

const repeating: Repeating = {
	data: { time: HOUR_MS },
	execute: (client) => ForEachGuild(client, RefreshTimeouts),
};

export default repeating;
