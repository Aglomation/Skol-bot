import type { SlashCommandSubcommandBuilder } from "discord.js";
import { IsLocked, LockChannel } from "../../../features/tempVoice.js";
import { Info, OkUnless } from "../../../utils/embeds.js";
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
	if (state === "state") {
		await interaction.editReply(Info(`Whitelist is **${IsLocked(channel) ? "on" : "off"}**.`));
		return;
	}

	const enabled = state === "enable";
	const problem = await LockChannel(channel, enabled);
	const note = enabled ? "\n-# Only operators and invited people can join, use `/tempvc invite`." : "";
	await interaction.editReply(OkUnless(problem, `Whitelist **${enabled ? "on" : "off"}** in <#${channel.id}>.${note}`));
}
