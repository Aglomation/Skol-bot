import type { Guild } from "discord.js";
import { FindAllNonNullKeys } from "./profileManager.js";
import { GetSwedenParts } from "./swedenTime.js";

export type BirthdayDate = { day: number; month: number; year: number };
// the pink every birthday embed uses
export const BIRTHDAY_COLOR = 0xff73b3;

export type SortedBirthday = { user: UserProfile; birthday: BirthdayDate | null };

// the date in Sweden at that moment
const SwedenDate = (timestamp: number): BirthdayDate => {
	const { year, month, day } = GetSwedenParts(timestamp);
	return { year, month, day };
};

/**
 * Today in Sweden, it is the same date whatever timezone the server is in
 */
export function TodayInSweden(now = new Date()): BirthdayDate {
	return SwedenDate(now.getTime());
}

export function IsLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

// a birthday saved without a year gets this year instead, it is a leap year so the 29th of February still works
export const HIDDEN_YEAR = 1604;

export const HasBirthYear = (birthday: { year: number }) => birthday.year !== HIDDEN_YEAR;

/**
 * A saved birthday as text, like 17 May 1990
 * Birthdays are saved as midnight UTC, discords <t:> times would show the day before for people west of that
 * @param timestamp Seconds
 */
export function FormatBirthday(timestamp: number): string {
	const date = new Date(timestamp * 1000);

	return date.toLocaleDateString("en-GB", {
		timeZone: "UTC",
		day: "numeric",
		month: "long",
		year: date.getUTCFullYear() === HIDDEN_YEAR ? undefined : "numeric",
	});
}

export function IsBirthdayOn(birthday: { month: number; day: number }, today: BirthdayDate): boolean {
	if (birthday.month === today.month && birthday.day === today.day) return true;

	return birthday.month === 2 && birthday.day === 29 && today.month === 3 && today.day === 1 && !IsLeapYear(today.year);
}

/**
 * Everyone in the server with a birthday, sorted by month and day (the year doesnt matter for the order)
 * @returns null if nobody has set one
 */
export const GetSortedBirthdays = async (guild: Guild): Promise<SortedBirthday[] | null> => {
	const users = await FindAllNonNullKeys("birthday", guild.id);
	if (users.length === 0) return null;

	return users
		.map((user): SortedBirthday => ({ user, birthday: user.birthday == null ? null : SwedenDate(user.birthday * 1000) }))
		.sort((a, b) => {
			if (!a.birthday || !b.birthday) return 0;
			return a.birthday.month - b.birthday.month || a.birthday.day - b.birthday.day;
		});
};

export type NextBirthdays = {
	group: SortedBirthday[]; // everyone that has it that day
	month: number;
	day: number;
	timestamp: number; // seconds, for discords <t:> times
};

/**
 * Finds the next birthday after today, and everyone who shares that day
 * If none are left this year it is the first one next year
 * @param list The list from GetSortedBirthdays
 */
export function GetNextBirthdays(list: SortedBirthday[], today: BirthdayDate = TodayInSweden()): NextBirthdays | null {
	const currentMonth = today.month;
	const currentDay = today.day;

	const upcoming = list.find(({ birthday }) =>
		!!birthday &&
		(birthday.month > currentMonth || (birthday.month === currentMonth && birthday.day > currentDay)),
	);
	const next = upcoming ?? list.find(({ birthday }) => !!birthday);
	if (!next?.birthday) return null;

	const { month, day } = next.birthday;
	const group = list.filter(({ birthday }) => birthday?.month === month && birthday.day === day);

	// today counts as passed, if the only birthday is today the next one is next year
	const hasPassed = month < currentMonth || (month === currentMonth && day <= currentDay);
	const year = hasPassed ? today.year + 1 : today.year;
	const timestamp = Math.floor(Date.UTC(year, month - 1, day) / 1000);

	return { group, month, day, timestamp };
}
