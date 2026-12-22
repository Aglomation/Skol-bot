import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { GetFullServerConfig } from "../../../utils/configManager.js";
import { COLORS } from "../../../utils/embeds.js";
import { HasPermission } from "../../../utils/permissions.js";
import { Mention, NotSet, SETTINGS } from "./settings.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("view")
		.setDescription("Show all the current server settings");

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

	const config = await GetFullServerConfig(interaction.guild.id);

	const lines = SETTINGS.map((setting) => {
		const value = config?.[setting.key];
		return `**${setting.label}:** ${value === null || value === undefined ? NotSet(setting) : Mention(setting, value)}`;
	});

	const embed = new EmbedBuilder()
		.setTitle("Server settings")
		.setDescription(lines.join("\n"))
		.setColor(COLORS.info);

	await interaction.editReply({ embeds: [embed] });
}
