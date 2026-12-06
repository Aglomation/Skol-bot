import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { BIRTHDAY_COLOR, FormatBirthday, SET_YOURS_FOOTER } from "../../../features/birthdays.js";
import { Warn } from "../../../utils/embeds.js";
import { GetDisplayName } from "../../../utils/memberUtils.js";
import { GetProfile } from "../../../utils/profileManager.js";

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

export default async function get(
	interaction: ChatInputCommandInteraction,
) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	const user = interaction.options.getUser("user") || interaction.user;
	const profile = await GetProfile(
		user.id,
		interaction.guild?.id as string
	);

	const birthday = profile?.birthday as UserProfile["birthday"] | null;

	// 0 is a real date (1970-01-01)
	if (birthday == null) {
		await interaction.editReply(Warn("That user hasn't set their birthday yet."));
		return;
	}

	// the name is only found for members the bot has cached
	const name = GetDisplayName(interaction.guild, user.id) ?? user.displayName;

	const embed = new EmbedBuilder()
		.setTitle(`🎂 ${name}'s birthday`)
		.setDescription(`**${FormatBirthday(birthday)}**`)
		.setThumbnail(user.displayAvatarURL())
		.setColor(BIRTHDAY_COLOR)
		.setFooter({ text: SET_YOURS_FOOTER });

	await interaction.editReply({
		embeds: [embed]
	});
}
