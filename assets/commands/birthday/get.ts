import type { SlashCommandSubcommandBuilder } from "discord.js";
import { ShowBirthday } from "../../../features/birthdays.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("get")
		.setDescription("Gets your birthday")
		.setDescriptionLocalizations({
			"sv-SE": "Hämtar din födelsedag",
		})
		.addUserOption((option) =>
			option
				.setName("user")
				.setDescription("Get birthday for another user")
				.setRequired(false),
		);

export default async function get(interaction: GuildCommandInteraction) {
	await ShowBirthday(interaction, interaction.options.getUser("user") ?? interaction.user);
}
