import type { SlashCommandSubcommandBuilder } from "discord.js";
import type { PolicyLanguage } from "../../../features/privacyPolicy.js";
import { SendPrivacyPolicy } from "../../../features/privacyPolicy.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("policy")
		.setDescription("Läs vår integritetspolicy / Review the privacy policy")
		.setDescriptionLocalization("en-US", "Read our privacy policy")
		.setDescriptionLocalization("sv-SE", "Läs vår integritetspolicy")
		.addStringOption((option) =>
			option
				.setName("language")
				.setDescription("Choose language (Default: Svenska)")
				.setDescriptionLocalization("en-US", "Choose language (Default: Svenska)")
				.setDescriptionLocalization("sv-SE", "Välj språk (Standard: Svenska)")
				.setRequired(false)
				.addChoices({ name: "Svenska", value: "sv" }, { name: "English", value: "en" }),
		);

export default async function command(interaction: GuildCommandInteraction) {
	await SendPrivacyPolicy(interaction, (interaction.options.getString("language") ?? "sv") as PolicyLanguage);
}
