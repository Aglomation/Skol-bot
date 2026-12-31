import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import type { Setting, SettingKey } from "../../../features/serverSettings.js";
import { MAX_NUMBER, Mention, RoleProblem, SETTINGS, TEXT_CHANNELS } from "../../../features/serverSettings.js";
import type { ServerSettings } from "../../../utils/configManager.js";
import { UpdateServerConfig } from "../../../utils/configManager.js";
import { COLORS, Fail, Warn } from "../../../utils/embeds.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => {
	subcommand
		.setName("set")
		.setDescription("Change one or more server settings at once");

	for (const setting of SETTINGS) {
		if (setting.type === "boolean") {
			subcommand.addBooleanOption((option) => option.setName(setting.name).setDescription(setting.description));
			continue;
		}
		if (setting.type === "number") {
			subcommand.addIntegerOption((option) => option.setName(setting.name).setDescription(setting.description).setMinValue(1).setMaxValue(MAX_NUMBER));
			continue;
		}
		if (setting.type === "role") {
			subcommand.addRoleOption((option) =>
				option.setName(setting.name).setDescription(setting.description),
			);
			continue;
		}

		subcommand.addChannelOption((option) =>
			option
				.setName(setting.name)
				.setDescription(setting.description)
				.addChannelTypes(...(setting.channelTypes ?? TEXT_CHANNELS)),
		);
	}

	return subcommand;
};

function Picked({ options }: GuildCommandInteraction, { type, name }: Setting): string | number | boolean | null {
	if (type === "boolean") return options.getBoolean(name);
	if (type === "number") return options.getInteger(name);
	return (type === "role" ? options.getRole(name) : options.getChannel(name))?.id ?? null;
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const changes: Partial<Record<SettingKey, string | number | boolean>> = {};
	const lines: string[] = [];
	for (const setting of SETTINGS) {
		const value = Picked(interaction, setting);
		if (value === null) continue;

		const role = setting.type === "role" ? interaction.options.getRole(setting.name) : null;
		const problem = role && RoleProblem(role, interaction.guild.id);
		if (problem) {
			await interaction.editReply(Warn(`**${setting.label}:** ${problem}`));
			return;
		}
		changes[setting.key] = value;
		lines.push(`**${setting.label}:** ${Mention(setting, value)}`);
	}

	if (lines.length === 0) {
		await interaction.editReply(Warn("Nothing picked, fill in at least one option."));
		return;
	}

	const saved = await UpdateServerConfig(interaction.guild.id, changes as ServerSettings);
	if (!saved) {
		await interaction.editReply(Fail("Couldn't save the settings, the database didn't answer. Try again in a moment."));
		return;
	}

	const embed = new EmbedBuilder()
		.setTitle("Settings updated")
		.setDescription(lines.join("\n"))
		.setColor(COLORS.success);

	await interaction.editReply({ embeds: [embed] });
}
