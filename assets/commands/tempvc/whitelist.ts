import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { Fail, Info, Ok } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTempChannel, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("whitelist")
			.setDescription("Only let invited users join your temporary voice channel")
			.addStringOption((option) =>
				option
					.setName("state")
					.setDescription("Turn the whitelist on or off")
					.setRequired(true)
					.addChoices(
						{ name: "Enable", value: "enable" },
						{ name: "Disable", value: "disable" },
						{ name: "Current State", value: "state" },
					),
			),
	);

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const channel = await GetTempChannel(interaction);
	if (!channel) return;

	const state = interaction.options.getString("state", true);
	const everyone = interaction.guild.roles.everyone;

	try {
		// the whitelist is on when everyone is denied connecting
		if (state === "state") {
			const enabled = channel.permissionOverwrites.cache.get(everyone.id)?.deny.has(PermissionFlagsBits.Connect);
			await interaction.editReply(Info(`🔒 Whitelist is **${enabled ? "on" : "off"}**`));
			return;
		}

		const enabled = state === "enable";
		await channel.permissionOverwrites.edit(everyone, {
			Connect: !enabled,
		});

		await interaction.editReply(
			Ok(
				`${enabled ? "🔒" : "🔓"} Whitelist **${enabled ? "on" : "off"}** in <#${channel.id}>` +
					(enabled ? "\n-# Only invited people and operators can join now, invite with `/tempvc invite`." : ""),
			),
		);
	} catch (error) {
		console.error("Failed to update temporary channel whitelist:", error);
		await interaction.editReply(Fail(`Couldn't change it: ${ExplainError(error)}`));
	}
}
