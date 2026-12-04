import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import {
	EmbedBuilder,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";

import { COLORS, Info } from "../../../utils/embeds.js";
import { GetDisplayName } from "../../../utils/memberUtils.js";
import { HasPermission } from "../../../utils/permissions.js";
import type { UserProfileKey } from "../../../utils/profileManager.js";
import { FindByValue } from "../../../utils/profileManager.js";

// the profile columns that can be searched
const LOOKUP_KEYS = [
	"id",
	"discordId",
	"serverId",
	"verifycode",
	"email",
] as const satisfies readonly UserProfileKey[];

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
		.setName("lookup")
		.setDescription("String lookup for user profiles (for support only)")
		.addStringOption((option) =>
			option
				.setName("lookup")
				.setDescription("Key to lookup")
				.setRequired(true)
				.addChoices(
					...LOOKUP_KEYS.map((key) => ({ name: key, value: key })),
				),
		)
		.addStringOption((option) =>
			option
				.setName("string")
				.setDescription("String to lookup")
				.setRequired(true),
		);

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	// the result has emails in it, so this is checked here too and not only by discord
	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

	const lookup = interaction.options.getString(
		"lookup",
		true,
	) as UserProfileKey;
	// emails and codes are saved in lowercase
	const typed = interaction.options.getString("string", true).trim();
	const value = lookup === "email" || lookup === "verifycode" ? typed.toLowerCase() : typed;

	// only profiles of this server
	const result = await FindByValue(lookup, value, interaction.guild.id);

	if (!result) {
		await interaction.editReply(Info("No user found with that value."));
		return;
	}

	const embed = new EmbedBuilder()
		.setTitle("🔎 User found")
		.setDescription(`Result: <@${result.discordId}> (${GetDisplayName(interaction.guild, result.discordId)})`)
		.setThumbnail(
			interaction.guild.members.cache
				.get(result.discordId)
				?.user.displayAvatarURL() ?? null,
		)
		.setAuthor({
			// an author name can only be 256 characters, the value can be way longer
			name: `Lookup for key:"${lookup}" with value:"${value}"`.slice(0, 250),
			iconURL: interaction.user.displayAvatarURL(),
		})
		.setColor(COLORS.info);

	for (const [key, value] of Object.entries(result)) {
		const displayValue = FormatValue(key, value);
		if (displayValue === "null" || displayValue === "undefined") continue;
		embed.addFields({ name: key, value: displayValue.slice(0, 1024), inline: false });
	}

	await interaction.editReply({
		embeds: [embed],
	});
};

function FormatValue(key: string, value: unknown): string {
	// the moderation list can get way too long for an embed
	if (key === "moderation" && Array.isArray(value)) return `${value.length} entries (use /moderation history)`;
	if (typeof value === "object" && value !== null) return JSON.stringify(value, null, 2);
	return String(value);
}
