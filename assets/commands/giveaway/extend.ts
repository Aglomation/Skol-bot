import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CanManageGiveaway, ExtendGiveaway, FindGiveaway, IsActive } from "../../../features/giveaway.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendRoutineLog } from "../../../utils/logChannel.js";
import { DiscordTime } from "../../../utils/format.js";


export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("extend")
		.setDescription("Make a giveaway run longer")
		.addStringOption((option) =>
			option.setName("giveaway").setDescription("The giveaway to extend").setAutocomplete(true).setRequired(true),
		)
		.addStringOption((option) =>
			option.setName("duration").setDescription("How much longer, like 30m, 2h or 1d").setRequired(true),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const durationMs = ParseDuration(interaction.options.getString("duration", true));
	// inf would make it never end, /giveaway end is for stopping it
	if (durationMs === null || durationMs < 1000 || !Number.isFinite(durationMs)) {
		await interaction.editReply(Fail("Use a duration of at least 1 second, like `30m`, `2h` or `1d`."));
		return;
	}
	const giveaway = await FindGiveaway(interaction.guild.id, interaction.options.getString("giveaway", true));
	if (!giveaway || !IsActive(giveaway)) {
		await interaction.editReply(Fail("Giveaway not found. Pick a running one from the list."));
		return;
	}

	if (!(await CanManageGiveaway(interaction, giveaway, "extend"))) return;

	// the new end is saved even when the message couldn't be edited, the message just shows the old time
	const edited = await ExtendGiveaway(interaction.client, giveaway, durationMs);
	const extended = `Extended by **${FormatDuration(durationMs)}**\n-# Now ends ${DiscordTime(giveaway.endsAt, "R")}.`;
	await interaction.editReply(edited ? Ok(extended) : Warn(`${extended}\n-# I couldn't update the giveaway message.`));
	await SendRoutineLog(interaction.client, interaction.guild.id, `${interaction.user.tag} extended the giveaway for **${giveaway.prize}** by ${FormatDuration(durationMs)}.`);
}
