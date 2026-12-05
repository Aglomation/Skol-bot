import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CityName, RemoveBreak } from "../../../../features/breaks.js";
import { Fail, Ok } from "../../../../utils/embeds.js";
import { SendLog } from "../../../../utils/logChannel.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("remove")
		.setDescription("Remove a school break")
		.addStringOption((option) => option.setName("break").setDescription("The break").setAutocomplete(true).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const removed = await RemoveBreak(interaction.guild.id, interaction.options.getString("break", true));
	if (!removed) {
		await interaction.editReply(Fail("That break doesn't exist, pick one from the list."));
		return;
	}

	await interaction.editReply(Ok(`🗑️ **${removed.name}** is removed from \`/lov\`.`));
	await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> removed the break **${removed.name}** (${removed.start} — ${removed.end}, ${CityName(removed.city)}).`);
}
