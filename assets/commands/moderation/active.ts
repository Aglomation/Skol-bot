import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { MakePages, SendPages, TYPE_INFO, UntilText } from "../../../features/modHistory.js";
import { Info } from "../../../utils/embeds.js";
import type { NumberedAction } from "../../../utils/moderationManager.js";
import { GetActiveBan, GetActiveMute, GetModProfiles } from "../../../utils/moderationManager.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("active")
		.setDescription("See who is muted or banned right now");

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const profiles = await GetModProfiles(interaction.guild.id, ["mute", "softban"]);

	const newestFirst = profiles
		.flatMap((profile) => [
			{ who: profile.userId, state: "banned", entry: GetActiveBan(profile) },
			{ who: profile.userId, state: "muted", entry: GetActiveMute(profile) },
		])
		.filter((active): active is typeof active & { entry: NumberedAction } => active.entry !== null)
		.sort((a, b) => b.entry.action.at - a.entry.action.at);

	if (newestFirst.length === 0) {
		await interaction.editReply(Info("Nobody is muted or banned right now."));
		return;
	}

	const lines = newestFirst.map(
		({ who, state, entry: { number, action } }) => `<@${who}> • ${state} ${UntilText(action)} (case #${number})\n> ${action.reason.slice(0, 200)}\n`,
	);

	const embed = new EmbedBuilder().setTitle("Active mutes and bans").setColor(TYPE_INFO.mute.color);
	await SendPages(interaction, embed, MakePages(lines, 8), `${lines.length} active • from the bot's history`);
}
