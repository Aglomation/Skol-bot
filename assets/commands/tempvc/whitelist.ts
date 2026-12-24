import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { Info, OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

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

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const state = interaction.options.getString("state", true);
	const everyone = interaction.guild.roles.everyone;

	if (state === "state") {
		const enabled = channel.permissionOverwrites.cache.get(everyone.id)?.deny.has(PermissionFlagsBits.Connect);
		await interaction.editReply(Info(`Whitelist is **${enabled ? "on" : "off"}**.`));
		return;
	}

	const enabled = state === "enable";
	// null and not true, that would also let in people whose role can't connect
	const problem = await Attempt("change the whitelist", channel.permissionOverwrites.edit(everyone, { Connect: enabled ? false : null }));
	const note = enabled ? "\n-# Only operators and invited people can join, use `/tempvc invite`." : "";
	await interaction.editReply(OkUnless(problem, `Whitelist **${enabled ? "on" : "off"}** in <#${channel.id}>.${note}`));
}
