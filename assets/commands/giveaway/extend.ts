import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { ExtendGiveaway, FindGiveaway, IsActive } from "../../../features/giveaway.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { HasPermission } from "../../../utils/permissions.js";


export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("extend")
		.setDescription("Extend a giveaway's duration")
		.addStringOption((option) =>
			option.setName("giveaway").setDescription("The giveaway to extend").setAutocomplete(true).setRequired(true),
		)
		.addStringOption((option) =>
			option.setName("duration").setDescription("The duration to add").setRequired(true),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const durationMs = ParseDuration(interaction.options.getString("duration", true));
	// inf would make it never end, /giveaway end is for stopping it
	if (durationMs === null || durationMs < 1000 || !Number.isFinite(durationMs)) {
		await interaction.editReply(Fail("The duration has to be at least 1 second, like `30m`, `2h` or `1d`."));
		return;
	}
	const giveaway = await FindGiveaway(interaction.guild.id, interaction.options.getString("giveaway", true));
	if (!giveaway || !IsActive(giveaway)) {
		await interaction.editReply(Fail("No running giveaway like that, pick one from the list."));
		return;
	}

	if (interaction.user.id !== giveaway.ownerId && !(await HasPermission(interaction, PermissionFlagsBits.Administrator))) {
		await interaction.editReply(Fail("You can't extend a giveaway you didn't start."));
		return;
	}

	// the new end is saved even when the message couldn't be edited, the message just shows the old time
	const edited = await ExtendGiveaway(interaction.client, giveaway, durationMs);
	const extended = `⏰ Extended by **${FormatDuration(durationMs)}**, it now ends <t:${Math.floor(giveaway.endsAt / 1000)}:R>.`;
	await interaction.editReply(edited ? Ok(extended) : Warn(`${extended}\n-# I couldn't update the giveaway message.`));
	await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} extended the giveaway for **${giveaway.prize}** by ${FormatDuration(durationMs)}.`);
}
