import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import type { ServerSettings } from "../../../utils/configManager.js";
import { GetFullServerConfig, UpdateServerConfig } from "../../../utils/configManager.js";
import { COLORS, Warn } from "../../../utils/embeds.js";
import { HasPermission } from "../../../utils/permissions.js";
import type { SettingKey } from "./settings.js";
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

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

	// only the options that were filled in get changed
	const changes: Partial<Record<SettingKey, string | number | boolean>> = {};
	for (const setting of SETTINGS) {
		if (setting.type === "boolean") {
			const enabled = interaction.options.getBoolean(setting.name);
			if (enabled !== null) changes[setting.key] = enabled;
			continue;
		}
		if (setting.type === "number") {
			const number = interaction.options.getInteger(setting.name);
			if (number !== null) changes[setting.key] = number;
			continue;
		}
		const value = setting.type === "role"
			? interaction.options.getRole(setting.name)
			: interaction.options.getChannel(setting.name);
		if (!value) continue;
		// @everyone is everyone, and a bot's own role can't be given to people
		// (only for roles, an old server's first channel can have the same id as the server)
		if (setting.type === "role" && (value.id === interaction.guild.id || ("managed" in value && value.managed))) {
			await interaction.editReply(Warn(`**${setting.label}** can't be ${value.id === interaction.guild.id ? "@everyone" : "a role that belongs to a bot or integration"}, pick another role.`));
			return;
		}
		changes[setting.key] = value.id;
	}

	if (Object.keys(changes).length === 0) {
		await interaction.editReply(Warn("Nothing picked, fill in at least one option."));
		return;
	}

	await UpdateServerConfig(interaction.guild.id, changes as ServerSettings);

	// get it again from the database so we only say saved if it actually saved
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
