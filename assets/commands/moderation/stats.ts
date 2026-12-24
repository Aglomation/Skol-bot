import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { CountByType, PUNISHMENTS, TYPE_INFO } from "../../../features/modHistory.js";
import { Tally } from "../../../utils/arrays.js";
import { DAY_MS } from "../../../utils/duration.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import type { ModActionType } from "../../../utils/moderationManager.js";
import { FlattenActions, GetActiveBan, GetActiveMute, GetModProfiles } from "../../../utils/moderationManager.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import { DaysOption, DEFAULT_DAYS } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("stats")
		.setDescription("Numbers about the moderation in this server")
		.addIntegerOption(DaysOption("count"));

function TopList(userIds: string[]): string {
	const top = Tally(userIds).slice(0, 5);
	return top.length > 0 ? top.map(([id, count], rank) => `${rank + 1}. <@${id}> • ${count}`).join("\n") : "Nobody";
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const days = interaction.options.getInteger("days") ?? DEFAULT_DAYS;

	const profiles = await GetModProfiles(interaction.guild.id);
	const entries = FlattenActions(profiles).filter((entry) => !entry.action.voided);

	if (entries.length === 0) {
		await interaction.editReply(Info("There is no moderation history yet."));
		return;
	}

	const since = Date.now() - days * DAY_MS;
	const recentEntries = entries.filter(({ action }) => action.at >= since);
	const punishments = recentEntries.filter(({ action }) => PUNISHMENTS.includes(action.type));

	const total = CountByType(entries.map(({ action }) => action));
	const recent = CountByType(recentEntries.map(({ action }) => action));
	const actionLines = (Object.keys(TYPE_INFO) as ModActionType[]).map((type) => `${TYPE_INFO[type].label}: **${recent[type]}** (${total[type]} total)`).join("\n");

	const muted = profiles.filter(GetActiveMute).length;
	const banned = profiles.filter(GetActiveBan).length;

	const embed = new EmbedBuilder()
		.setTitle(`Moderation stats, last ${days} days`)
		.addFields(
			{ name: "Actions", value: actionLines },
			{ name: "Active right now", value: `${muted} muted\n${banned} banned`, inline: true },
			{ name: "Users with history", value: `${profiles.length}`, inline: true },
			{ name: "Most active moderators", value: TopList(punishments.flatMap(({ action }) => action.by ?? [])) },
			{ name: "Most actioned users", value: TopList(punishments.map(({ userId }) => userId)) },
		)
		.setColor(COLORS.info)
		.setTimestamp();

	await interaction.editReply({ embeds: [embed] });
}
