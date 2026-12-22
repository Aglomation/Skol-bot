import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { GetInvites } from "../../../features/invites.js";
import { Info } from "../../../utils/embeds.js";
import { Plural } from "../../../utils/format.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("who")
		.setDescription("See who invited someone")
		.addUserOption((option) =>
			option
				.setName("user")
				.setDescription("Leave empty for yourself")
				.setRequired(false),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const user = interaction.options.getUser("user") ?? interaction.user;
	const { invitedBy, invited } = await GetInvites(interaction.guildId as string, user.id);
	const by = invitedBy ? `<@${user.id}> was invited by <@${invitedBy}>.` : `I don't know who invited <@${user.id}>.`;

	await interaction.editReply(Info(`${by}\n-# Has invited ${Plural(invited.length, "person", "people")} who are still here.`));
}
