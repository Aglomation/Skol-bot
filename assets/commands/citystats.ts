import type { Guild } from "discord.js";
import { EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { FormatGrowth, GetSnapshots } from "../../features/memberHistory.js";
import type { Schools } from "../../features/schools.js";
import { GetSchools } from "../../features/schools.js";
import { YEARS } from "../../features/verify/options.js";
import { Sum } from "../../utils/arrays.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { COLORS, Fail, Warn } from "../../utils/embeds.js";
import { Plural } from "../../utils/format.js";
import { LoadAllMembers } from "../../utils/memberUtils.js";

const YEARS_AT_SCHOOL = 3;

// "25" but not "other", that one is for teachers
const STUDENT_YEARS = YEARS.filter((year) => year.roleId && /^\d+$/.test(year.key));
const CURRENT_YEARS = STUDENT_YEARS.filter((year) => !year.alumni);

type CityStats = {
	name: string;
	members: number;
	students: number;
	percentage: number;
};

type OrderMode = {
	label: string;
	years: typeof STUDENT_YEARS;
	byPercentage: boolean;
	singleYear: boolean;
};

function ResolveOrder(order: string): OrderMode {
	if (order === "all") return { label: "Total", years: STUDENT_YEARS, byPercentage: false, singleYear: false };
	if (order === "current") return { label: "Nuvarande", years: CURRENT_YEARS, byPercentage: true, singleYear: false };

	return { label: order, years: STUDENT_YEARS.filter((year) => `åk${year.key}` === order), byPercentage: false, singleYear: true };
}

function MedalOrPosition(position: number): string {
	return ["🥇", "🥈", "🥉"][position - 1] ?? String(position);
}

function CountMembers(guild: Guild, roleId: string, extraRoleIds: string[]): number {
	const role = guild.roles.cache.get(roleId);
	if (!role) return 0;

	return role.members.filter((member) => extraRoleIds.every((id) => member.roles.cache.has(id))).size;
}

function CountCities(guild: Guild, schools: Schools, verifiedRoleId: string, mode: OrderMode): CityStats[] {
	return Object.entries(schools).map(([name, school]) => {
		const members = Sum(mode.years.map((year) => CountMembers(guild, school.id, [verifiedRoleId, year.roleId as string])));
		const countedStudents = mode.singleYear ? school.studentCount / YEARS_AT_SCHOOL : school.studentCount;

		return { name, members, students: school.studentCount, percentage: countedStudents > 0 ? (members / countedStudents) * 100 : 0 };
	});
}

function FormatCityLine(city: CityStats, mode: OrderMode): string {
	const percentage = Math.round(city.percentage);
	if (mode.byPercentage) return `${city.members} av ${city.students} elever · **${percentage}%**`;
	if (mode.singleYear) return `${city.members} av ≈${Math.round(city.students / YEARS_AT_SCHOOL)} elever · **${percentage}%**`;

	return Plural(city.members, "medlem", "medlemmar");
}

function FormatSummary(cities: CityStats[], mode: OrderMode): string {
	const members = Sum(cities.map((city) => city.members));
	if (!mode.byPercentage && !mode.singleYear) return `Servermedlemmar: **${members}**`;

	const students = Sum(cities.map((city) => (mode.singleYear ? city.students / YEARS_AT_SCHOOL : city.students)));
	const participation = students > 0 ? (members / students) * 100 : 0;
	const studentsShown = mode.singleYear ? `≈${Math.round(students)}` : students;

	return `Servermedlemmar: **${members}** · Elever totalt: **${studentsShown}** · Deltagande: **≈${Math.round(participation)}%**`;
}

async function ShowGrowth(interaction: GuildCommandInteraction, days: number) {
	const snapshots = await GetSnapshots(interaction.guild.id, days);
	if (snapshots.length < 2) {
		await interaction.editReply(Warn("Not enough history yet, it saves once a day."));
		return;
	}

	const embed = new EmbedBuilder()
		.setTitle(`📈 Verifierade per stad, ${days} dagar`)
		.setDescription(`\`\`\`\n${FormatGrowth(snapshots).join("\n")}\n\`\`\``)
		.setFooter({ text: `${snapshots[0][0]} till ${snapshots[snapshots.length - 1][0]}` })
		.setColor(COLORS.info);

	await interaction.editReply({ embeds: [embed] });
}

async function ShowLeaderboard(interaction: GuildCommandInteraction, order: string) {
	const guild = interaction.guild;
	const verifiedRoleId = await GetServerConfig(guild.id, "verifiedRoleId");
	if (!verifiedRoleId) {
		await interaction.editReply(Fail("The verified role isn't set up."));
		return;
	}

	const schools = await GetSchools();
	if (Object.keys(schools).length === 0) {
		await interaction.editReply(Fail("The school list hasn't loaded yet, try again in a minute."));
		return;
	}

	await LoadAllMembers(guild).catch((error) => console.error("Could not fetch the members for /citystats:", error));

	const mode = ResolveOrder(order);
	const cities = CountCities(guild, schools, verifiedRoleId, mode).sort((a, b) =>
		mode.byPercentage ? b.percentage - a.percentage : b.members - a.members,
	);

	const embed = new EmbedBuilder()
		.setTitle(`Deltagare per stad · ${mode.label}`)
		.setDescription(FormatSummary(cities, mode))
		.addFields(cities.map((city, index) => ({ name: `${MedalOrPosition(index + 1)} ${city.name}`, value: FormatCityLine(city, mode), inline: false })))
		.setColor(COLORS.info)
		.setTimestamp()
		.setFooter({ text: `Data: Skolverket API ${mode.singleYear ? "& Guessing " : ""}🥵` });

	await interaction.editReply({ embeds: [embed] });
}

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("citystats")
		.setDescription("Get the current amount of members per region")
		.setContexts(InteractionContextType.Guild)
		.addStringOption((option) =>
			option
				.setName("order")
				.setDescription("Order the leaderboard by specific year")
				.addChoices(
					{ name: "Nuvarande", value: "current" },
					{ name: "Total", value: "all" },
					...STUDENT_YEARS.map((year) => ({ name: `Åk ${year.key}`, value: `åk${year.key}` })),
				)
		)
		.addIntegerOption((option) =>
			option
				.setName("growth")
				.setDescription("Show how many verified members each city got over the last days instead")
				.addChoices(
					{ name: "7 days", value: 7 },
					{ name: "30 days", value: 30 },
					{ name: "90 days", value: 90 },
				)
		),

	async execute(interaction: GuildCommandInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const growthDays = interaction.options.getInteger("growth");
		if (growthDays) await ShowGrowth(interaction, growthDays);
		else await ShowLeaderboard(interaction, interaction.options.getString("order") ?? "current");
	},
};

export default command;
