import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import type { Setting } from "../../../features/serverSettings.js";
import { SETTINGS } from "../../../features/serverSettings.js";
import type { ServerSettings } from "../../../utils/configManager.js";
import { GetFullServerConfig, UpdateServerConfig } from "../../../utils/configManager.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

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

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const setting = SETTINGS.find((candidate) => candidate.name === interaction.options.getString("setting", true)) as Setting;

	const config = await GetFullServerConfig(interaction.guild.id);
	if (config?.[setting.key] == null) {
		await interaction.editReply(Warn(`**${setting.label}** isn't set.`));
		return;
	}

	const cleared = await UpdateServerConfig(interaction.guild.id, { [setting.key]: null } as ServerSettings);
	if (!cleared) {
		await interaction.editReply(Fail(`Couldn't clear **${setting.label}**, the database didn't answer. Try again in a moment.`));
		return;
	}

	await interaction.editReply(Ok(`**${setting.label}** cleared.`));
}
