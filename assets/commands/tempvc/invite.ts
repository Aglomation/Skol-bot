import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTempChannel, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("invite")
			.setDescription("Let someone see and join your temporary voice channel, also when the whitelist is on")
			.addUserOption((option) =>
				option
					.setName("user")
					.setDescription("The user to invite")
					.setRequired(true),
			),
	);

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const channel = await GetTempChannel(interaction);
	if (!channel) return;

	const user = interaction.options.getUser("user", true);
	if (user.bot) {
		await interaction.editReply(Fail("Bots can't be invited."));
		return;
	}

	try {
		await channel.permissionOverwrites.edit(user.id, {
			ViewChannel: true,
			Connect: true,
			Speak: true,
		});

		await interaction.editReply(Ok(`📨 Invited <@${user.id}> to <#${channel.id}>\n-# They can join and see it even with the whitelist on.`));
	} catch (error) {
		console.error("Failed to invite user to temporary channel:", error);
		await interaction.editReply(Fail(`Couldn't change it: ${ExplainError(error)}`));
	}
}
