import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import type { ServerSettings } from "../../../utils/configManager.js";
import { GetFullServerConfig, UpdateServerConfig } from "../../../utils/configManager.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { HasPermission } from "../../../utils/permissions.js";
import { SETTINGS } from "./settings.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("clear")
		.setDescription("Remove a server setting")
		.addStringOption((option) =>
			option
				.setName("setting")
				.setDescription("The setting to remove")
				.setRequired(true)
				.addChoices(...SETTINGS.map((setting) => ({ name: setting.label, value: setting.name }))),
		);

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

	const setting = SETTINGS.find((candidate) => candidate.name === interaction.options.getString("setting", true));
	if (!setting) {
		await interaction.editReply(Fail("Unknown setting."));
		return;
	}

	// no point making a config just to clear something
	const config = await GetFullServerConfig(interaction.guild.id);
	if (!config?.[setting.key]) {
		await interaction.editReply(Warn(`**${setting.label}** isn't set.`));
		return;
	}

	await UpdateServerConfig(interaction.guild.id, { [setting.key]: null } as ServerSettings);

	const saved = await GetFullServerConfig(interaction.guild.id, true);
	if (saved?.[setting.key]) {
		await interaction.editReply(Fail(`Couldn't clear **${setting.label}**.`));
		return;
	}

	await interaction.editReply(Ok(`**${setting.label}** cleared.`));
}
