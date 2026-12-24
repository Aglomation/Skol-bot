import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { CityName, RemoveBreak } from "../../../../features/breaks.js";
import { Fail, Ok } from "../../../../utils/embeds.js";
import { LogAction } from "../../../../utils/logChannel.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("remove")
		.setDescription("Remove a school break")
		.addStringOption((option) => option.setName("break").setDescription("The break").setAutocomplete(true).setRequired(true));

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const removed = await RemoveBreak(interaction.guild.id, interaction.options.getString("break", true));
	if (!removed) {
		await interaction.editReply(Fail("That break doesn't exist, pick one from the list."));
		return;
	}

	await interaction.editReply(Ok(`Removed **${removed.name}** from \`/lov\`.`));
	await LogAction(interaction, `removed the break **${removed.name}** (${removed.start} to ${removed.end}, ${CityName(removed.city)}).`);
}
