import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import type { ServerSettings } from "../../../utils/configManager.js";
import { GetFullServerConfig, UpdateServerConfig } from "../../../utils/configManager.js";
import { COLORS, Warn } from "../../../utils/embeds.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import type { Setting, SettingKey } from "./settings.js";
import { Mention, SETTINGS, TEXT_CHANNELS } from "./settings.js";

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
			subcommand.addIntegerOption((option) => {
				option.setName(setting.name).setDescription(setting.description);
				if (setting.min !== undefined) option.setMinValue(setting.min);
				if (setting.max !== undefined) option.setMaxValue(setting.max);
				return option;
			});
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
	for (const setting of SETTINGS) {
		const value = Picked(interaction, setting);
		if (value === null) continue;

		const role = setting.type === "role" ? interaction.options.getRole(setting.name) : null;
		if (role?.managed || role?.id === interaction.guild.id) {
			await interaction.editReply(Warn(`**${setting.label}** can't be ${role.managed ? "a role that belongs to a bot or integration" : "@everyone"}, pick another role.`));
			return;
		}
		changes[setting.key] = value;
	}

	if (Object.keys(changes).length === 0) {
		await interaction.editReply(Warn("Nothing picked, fill in at least one option."));
		return;
	}

	await UpdateServerConfig(interaction.guild.id, changes as ServerSettings);

	// true skips the cache, so this is what really got saved
	const saved = await GetFullServerConfig(interaction.guild.id, true);

	const lines: string[] = [];
	let failed = false;
	for (const setting of SETTINGS) {
		const id = changes[setting.key];
		if (id === undefined) continue;

		if (saved?.[setting.key] === id) {
			lines.push(`**${setting.label}:** ${Mention(setting, id)}`);
		} else {
			failed = true;
			lines.push(`**${setting.label}:** failed to save`);
		}
	}

	const embed = new EmbedBuilder()
		.setTitle(failed ? "Some settings didn't save" : "Settings updated")
		.setDescription(lines.join("\n"))
		.setColor(failed ? COLORS.warning : COLORS.success);

	await interaction.editReply({ embeds: [embed] });
}
