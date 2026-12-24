import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { GetFullServerConfig } from "../../../utils/configManager.js";
import { COLORS } from "../../../utils/embeds.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import { Mention, NotSet, SETTINGS } from "./settings.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("view")
		.setDescription("Show all the current server settings");

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const config = await GetFullServerConfig(interaction.guild.id);

	const lines = SETTINGS.map((setting) => {
		const value = config?.[setting.key];
		return `**${setting.label}:** ${value == null ? NotSet(setting) : Mention(setting, value)}`;
	});

	const embed = new EmbedBuilder()
		.setTitle("Server settings")
		.setDescription(lines.join("\n"))
		.setColor(COLORS.info);

	await interaction.editReply({ embeds: [embed] });
}
