import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import type { ModAction, ModActionType } from "../../../utils/moderationManager.js";
import { FlattenActions, GetActiveBan, GetActiveMute, GetModProfiles } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { TYPE_INFO } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("stats")
		.setDescription("Numbers about the moderation in this server")
		.addIntegerOption((option) =>
			option
				.setName("days")
				.setDescription("How many days back to count (default 30)")
				.setMinValue(1)
				.setMaxValue(3650)
				.setRequired(false),
		);

const DAY_MS = 24 * 60 * 60 * 1000;

// notes, unmutes and unbans don't say much about how much a moderator or a user is involved
const ACTIONS_THAT_COUNT_AS_INVOLVED: ModActionType[] = ["warn", "mute", "kick", "softban"];

type ServerProfile = Awaited<ReturnType<typeof GetModProfiles>>[number];

function TopList(counts: Map<string, number>, max = 5): string {
	const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, max);
	return top.length > 0 ? top.map(([id, count], rank) => `${rank + 1}. <@${id}> • ${count}`).join("\n") : "Nobody";
}

const increment = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);

/**
 * Counts the actions, in total and since a time, and who the active moderators and the most actioned users are (since that time)
 */
function CountActions(entries: { userId: string; action: ModAction }[], since: number) {
	const total: Record<string, number> = {};
	const recent: Record<string, number> = {};
	const moderators = new Map<string, number>();
	const users = new Map<string, number>();

	for (const { userId, action } of entries) {
		total[action.type] = (total[action.type] ?? 0) + 1;
		if (action.at < since) continue;

		recent[action.type] = (recent[action.type] ?? 0) + 1;

		if (ACTIONS_THAT_COUNT_AS_INVOLVED.includes(action.type)) {
			increment(users, userId);
			if (action.by) increment(moderators, action.by);
		}
	}

	return { total, recent, moderators, users };
}

/** How many users are muted or banned right now */
function CountActivePunishments(profiles: ServerProfile[]) {
	let muted = 0;
	let banned = 0;

	for (const profile of profiles) {
		const profileData = { moderation: profile.actions };
		if (GetActiveMute(profileData)) muted++;
		if (GetActiveBan(profileData)) banned++;
	}

	return { muted, banned };
}

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const days = interaction.options.getInteger("days") ?? 30;

	const profiles = await GetModProfiles(interaction.guild.id);
	// a voided action was a mistake, it doesn't count
	const entries = FlattenActions(profiles).filter((entry) => !entry.action.voided);

	if (entries.length === 0) {
		await interaction.editReply(Info("There is no moderation history yet."));
		return;
	}

	const { total, recent, moderators, users } = CountActions(entries, Date.now() - days * DAY_MS);
	const active = CountActivePunishments(profiles);

	const actionLines = (Object.keys(TYPE_INFO) as ModActionType[])
		.map((type) => `${TYPE_INFO[type].emoji} ${TYPE_INFO[type].label}: **${recent[type] ?? 0}** (${total[type] ?? 0} total)`)
		.join("\n");

	const embed = new EmbedBuilder()
		.setTitle(`📊 Moderation stats (last ${days} days)`)
		.addFields(
			{ name: "Actions", value: actionLines },
			{ name: "Active right now", value: `🔇 ${active.muted} muted\n🔨 ${active.banned} banned`, inline: true },
			{ name: "Users with history", value: `${profiles.length}`, inline: true },
			{ name: "Most active moderators", value: TopList(moderators) },
			{ name: "Most actioned users", value: TopList(users) },
		)
		.setColor(COLORS.info)
		.setTimestamp();

	await interaction.editReply({ embeds: [embed] });
}
