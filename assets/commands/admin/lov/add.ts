import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { AddBreak, CityName, MAX_BREAK_NAME_LENGTH } from "../../../../features/breaks.js";
import { CITIES } from "../../../../features/verify/options.js";
import { Fail, Ok } from "../../../../utils/embeds.js";
import { SendLog } from "../../../../utils/logChannel.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("add")
		.setDescription("Add a school break, the LBS schools get theirs from lbs.se already")
		.addStringOption((option) => option.setName("name").setDescription("Like Sportlov").setMaxLength(MAX_BREAK_NAME_LENGTH).setRequired(true))
		.addStringOption((option) => option.setName("start").setDescription("The first day off, like 2027-02-22").setMaxLength(10).setRequired(true))
		.addStringOption((option) => option.setName("end").setDescription("The last day off, like 2027-02-26").setMaxLength(10).setRequired(true))
		.addStringOption((option) =>
			option
				.setName("city")
				.setDescription("Only for this city, replaces the break with the same name from lbs.se. Empty is every city")
				.addChoices(CITIES.map((city) => ({ name: city.label, value: city.key }))),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const schoolBreak = await AddBreak(
		interaction.guild.id,
		interaction.options.getString("name", true),
		interaction.options.getString("start", true),
		interaction.options.getString("end", true),
		interaction.options.getString("city"),
	);
	if (typeof schoolBreak === "string") {
		await interaction.editReply(Fail(schoolBreak));
		return;
	}

	const where = `${schoolBreak.start} — ${schoolBreak.end}, ${CityName(schoolBreak.city)}`;
	await interaction.editReply(Ok(`🏖️ **${schoolBreak.name}** (${where}) is added to \`/lov\`.`));
	await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> added the break **${schoolBreak.name}** (${where}).`);
}
