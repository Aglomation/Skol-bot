import type { SlashCommandSubcommandBuilder } from "discord.js";
import {
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	PermissionFlagsBits,
} from "discord.js";
import { BuildReadButtons, VERIFY_BUTTON_ID } from "../../../../features/verify/terms.js";
import { GetUsableChannel } from "../../../../utils/channels.js";
import { Row } from "../../../../utils/components.js";
import { COLORS } from "../../../../utils/embeds.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("verify")
		.setDescription("Sends the message with button for verification");

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.BanMembers))) return;

	const channel = await GetUsableChannel(interaction);
	if (!channel) return;

	const embed = new EmbedBuilder()
		.setTitle("Verifiera din LBS-mejl")
		.setDescription("Tryck på knappen nedan för att verifiera dig.")
		.setColor(COLORS.sky)
		.setThumbnail("https://cdn.discordapp.com/icons/1497140069746741338/28df0568dc08e6808436dcc53f3bc09b.webp");

	const button = new ButtonBuilder()
		.setCustomId(VERIFY_BUTTON_ID)
		.setLabel("Verifiera dig")
		.setEmoji("✅")
		.setStyle(ButtonStyle.Success);

	await channel.send({ embeds: [embed], components: [Row(button, ...BuildReadButtons())] });
	await interaction.deleteReply();
}
