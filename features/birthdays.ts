import type { CommandInteraction, Guild, GuildMember, Role, User } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { IsTextChannel } from "../utils/channels.js";
import { GetServerConfig } from "../utils/configManager.js";
import { Info } from "../utils/embeds.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { FetchMembers, GetDisplayName, LoadAllMembers } from "../utils/memberUtils.js";
import { BotPermissionProblem } from "../utils/permissions.js";
import { FindAllNonNullKeys, GetProfile } from "../utils/profileManager.js";
import type { DateParts } from "../utils/swedenTime.js";
import { GetSwedenParts, TodayInSweden, UtcMidnight } from "../utils/swedenTime.js";

export const BIRTHDAY_COLOR = 0xff73b3;
export const SET_YOURS_FOOTER = "Set yours with /birthday set";

export type SortedBirthday = { user: UserProfile; birthday: DateParts };

// saved in seconds as midnight UTC, that is the same day in Sweden
const ToBirthday = (saved: number): DateParts => GetSwedenParts(saved * 1000);
export const FromBirthday = (birthday: DateParts): number => UtcMidnight(birthday) / 1000;

function IsLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

type DayOfYear = { month: number; day: number };

// saved when no year was given, a leap year so the 29th of February still works
export const HIDDEN_YEAR = 1604;

export const CompareDates = (a: DayOfYear, b: DayOfYear): number => a.month - b.month || a.day - b.day;

export const AgeToday = (birthday: DateParts, today: DateParts): number => today.year - birthday.year - (CompareDates(birthday, today) <= 0 ? 0 : 1);

export const HasBirthYear = (birthday: { year: number }) => birthday.year !== HIDDEN_YEAR;

export const MonthName = (month: number): string => new Date(Date.UTC(2000, month - 1)).toLocaleDateString("en-GB", { timeZone: "UTC", month: "long" });

// not a <t:> time, discord would show the day before to people west of UTC
export function FormatBirthday(saved: number): string {
	const { year, month, day } = ToBirthday(saved);
	return `${day} ${MonthName(month)}${year === HIDDEN_YEAR ? "" : ` ${year}`}`;
}

export function IsBirthdayOn(birthday: DayOfYear, today: DateParts): boolean {
	if (birthday.month === today.month && birthday.day === today.day) return true;

	return birthday.month === 2 && birthday.day === 29 && today.month === 3 && today.day === 1 && !IsLeapYear(today.year);
}

const BirthdayOf = (user: UserProfile): DateParts => ToBirthday(user.birthday as number);

export const GetSortedBirthdays = async (guild: Guild): Promise<SortedBirthday[]> =>
	(await FindAllNonNullKeys("birthday", guild.id)).map((user) => ({ user, birthday: BirthdayOf(user) })).sort((a, b) => CompareDates(a.birthday, b.birthday));

export type NextBirthdays = {
	group: SortedBirthday[];
	month: number;
	day: number;
	at: number;
};

export function GetNextBirthdays(list: SortedBirthday[], today = TodayInSweden()): NextBirthdays | null {
	const upcoming = list.find(({ birthday }) => CompareDates(birthday, today) > 0);
	const next = upcoming ?? list[0];
	if (!next) return null;

	const { month, day } = next.birthday;
	const group = list.filter(({ birthday }) => CompareDates(birthday, next.birthday) === 0);
	return { group, month, day, at: UtcMidnight({ year: upcoming ? today.year : today.year + 1, month, day }) };
}

export async function ShowBirthday(interaction: CommandInteraction<"cached">, user: User): Promise<void> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const birthday = (await GetProfile(user.id, interaction.guild.id))?.birthday ?? null;
	if (birthday === null) {
		await interaction.editReply(Info("That user hasn't set their birthday yet."));
		return;
	}

	const embed = new EmbedBuilder()
		.setTitle(`🎂 ${GetDisplayName(interaction.guild, user.id) ?? user.displayName}'s birthday`)
		.setDescription(`**${FormatBirthday(birthday)}**`)
		.setThumbnail(user.displayAvatarURL())
		.setColor(BIRTHDAY_COLOR)
		.setFooter({ text: SET_YOURS_FOOTER });
	await interaction.editReply({ embeds: [embed] });
}

function AnnouncementLine(guild: Guild, user: UserProfile, currentYear: number): string {
	const name = `${GetDisplayName(guild, user.discordId)} (<@${user.discordId}>)`;
	const birthday = BirthdayOf(user);
	return HasBirthYear(birthday) ? `${name} - ${currentYear - birthday.year} years old` : name;
}

// so a restart, or setting a birthday on the day itself, can't post the same message twice
const announcedStore = CreateJsonStore<{ day: string; keys: string[] }>("./cache/birthdaysAnnounced.json", () => ({ day: "", keys: [] }));

async function AnnounceBirthdays(guild: Guild, members: UserProfile[]): Promise<void> {
	const today = TodayInSweden();
	const day = `${today.year}-${today.month}-${today.day}`;

	const announced = await announcedStore.Get();
	if (announced.day !== day) {
		announced.day = day;
		announced.keys = [];
	}

	const channelId = await GetServerConfig(guild.id, "birthdayChannel");
	const birthdayChannel = channelId ? guild.channels.cache.get(channelId) : undefined;
	if (!IsTextChannel(birthdayChannel) || BotPermissionProblem(birthdayChannel, [PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks])) return;

	const youngestFirst = members
		.filter((member) => !announced.keys.includes(`${guild.id}:${member.discordId}`))
		.sort((a, b) => BirthdayOf(b).year - BirthdayOf(a).year);
	if (youngestFirst.length === 0) return;

	const embed = new EmbedBuilder()
		.setTitle("🎉 Happy Birthday!")
		.setDescription(youngestFirst.map((member) => AnnouncementLine(guild, member, today.year)).join("\n"))
		.setFooter({ text: SET_YOURS_FOOTER })
		.setColor(BIRTHDAY_COLOR);

	const response = await birthdayChannel.send({ embeds: [embed] });

	for (const member of youngestFirst) announced.keys.push(`${guild.id}:${member.discordId}`);
	await announcedStore.Save();

	response.react("🎉").catch(() => null);
}

async function GetBirthdayRole(guild: Guild) {
	const roleId = await GetServerConfig(guild.id, "birthdayRoleId");
	const role = roleId ? guild.roles.cache.get(roleId) : undefined;
	if (role && !role.editable) {
		console.warn(`The birthday role in ${guild.id} is above the bot's role, so it can't be given.`);
		return undefined;
	}
	return role;
}

async function GiveBirthdayRole(member: GuildMember, role?: Role): Promise<void> {
	const given = role ?? (await GetBirthdayRole(member.guild));
	if (given && !member.roles.cache.has(given.id)) await member.roles.add(given, "Happy birthday").catch((error) => console.error("Could not give the birthday role:", error));
}

async function UpdateBirthdayRoles(guild: Guild, birthdayIds: string[]): Promise<void> {
	const role = await GetBirthdayRole(guild);
	if (!role) return;

	// role.members only has the members that are in the cache
	await LoadAllMembers(guild).catch((error) => console.error("Could not fetch the members for the birthday role:", error));

	const today = new Set(birthdayIds);
	for (const member of role.members.values()) {
		if (!today.has(member.id)) await member.roles.remove(role, "The birthday is over").catch((error) => console.error("Could not take the birthday role:", error));
	}
	for (const id of birthdayIds) {
		const member = guild.members.cache.get(id);
		if (member) await GiveBirthdayRole(member, role);
	}
}

export async function CelebrateBirthdays(guild: Guild): Promise<void> {
	if (!(await GetServerConfig(guild.id, "birthdayChannel")) && !(await GetServerConfig(guild.id, "birthdayRoleId"))) return;

	const today = TodayInSweden();
	const born = (await FindAllNonNullKeys("birthday", guild.id)).filter((user) => IsBirthdayOn(BirthdayOf(user), today));
	const inServer = new Set((await FetchMembers(guild, born.map((user) => user.discordId))).map((member) => member.id));

	await AnnounceBirthdays(guild, born.filter((user) => inServer.has(user.discordId)));
	await UpdateBirthdayRoles(guild, [...inServer]);
}

export async function CelebrateMember(member: GuildMember): Promise<void> {
	const profile = await GetProfile(member.id, member.guild.id);
	if (!profile || profile.birthday === null || !IsBirthdayOn(BirthdayOf(profile), TodayInSweden())) return;

	await AnnounceBirthdays(member.guild, [profile]);
	await GiveBirthdayRole(member);
}
