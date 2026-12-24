import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { AgeToday, CelebrateMember, FormatBirthday, FromBirthday, HIDDEN_YEAR } from "../../../features/birthdays.js";
import { COLORS, Fail } from "../../../utils/embeds.js";
import { IsTeacher } from "../../../utils/permissions.js";
import { PROFILE_FAILED, UpdateProfile } from "../../../utils/profileManager.js";
import { ParseDate, TodayInSweden } from "../../../utils/swedenTime.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("set")
		.setDescription("Sets your birthday, everyone on the server can see it")
		.setDescriptionLocalizations({
			"sv-SE": "Ändrar din födelsedag, alla på servern kan se den",
		})
		.addStringOption((option) =>
			option
				.setName("date")
				.setDescription("Your birthday (YYYY-MM-DD)")
				.setDescriptionLocalizations({
					"sv-SE": "Din födelsedag (ÅÅÅÅ-MM-DD)",
				})
				.setRequired(true),
		)
		.addBooleanOption((option) =>
			option
				.setName("hide_year")
				.setDescription("Don't save or show your birth year and age")
				.setDescriptionLocalizations({
					"sv-SE": "Spara och visa inte ditt födelseår och din ålder",
				}),
		);

const OLDEST_YEAR = 1900;
const MIN_STUDENT_AGE = 13;
const MAX_STUDENT_AGE = 30;

function BuildConfirmation(interaction: GuildCommandInteraction, birthday: number, hideYear: boolean, ageNow: number) {
	return new EmbedBuilder()
		.setTitle("🎂 Birthday set")
		.setDescription(`**${FormatBirthday(birthday)}**\n-# ${hideYear ? "Birth year hidden" : `Turning **${ageNow + 1}** next`}`)
		.setThumbnail(interaction.user.displayAvatarURL())
		.setFooter({ text: "Remove with /birthday clear" })
		.setColor(COLORS.success);
}

export default async function set(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const hideYear = interaction.options.getBoolean("hide_year") ?? false;
	const today = TodayInSweden();

	const birthday = ParseDate(interaction.options.getString("date", true));
	if (!birthday) {
		await interaction.editReply(Fail("That date doesn't exist, write it like **YYYY-MM-DD**."));
		return;
	}
	if (birthday.year < OLDEST_YEAR || birthday.year > today.year) {
		await interaction.editReply(Fail("Invalid year."));
		return;
	}

	const age = AgeToday(birthday, today);
	if ((age > MAX_STUDENT_AGE || age < MIN_STUDENT_AGE) && !(await IsTeacher(interaction.member))) {
		await interaction.editReply(Fail("That year doesn't look right. If it really is your birthday, open a ticket."));
		return;
	}

	const newBirthday = FromBirthday(hideYear ? { ...birthday, year: HIDDEN_YEAR } : birthday);
	const saved = await UpdateProfile(interaction.user.id, interaction.guild.id, { birthday: newBirthday });
	if (saved === PROFILE_FAILED) {
		await interaction.editReply(Fail("Couldn't save your birthday, try again later."));
		return;
	}

	await interaction.editReply({ embeds: [BuildConfirmation(interaction, newBirthday, hideYear, age)] });

	await CelebrateMember(interaction.member).catch((error) => console.error("Could not celebrate a birthday:", error));
}
