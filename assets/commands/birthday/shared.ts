import type { BirthdayDate } from "../../../utils/birthdayUtils.js";

export const SET_YOURS_FOOTER = "Set yours with /birthday set";

/**
 * How old someone born on the birthday is on the given day
 */
export function AgeOn(birthday: BirthdayDate, today: BirthdayDate): number {
	const hasHadBirthday =
		today.month > birthday.month ||
		(today.month === birthday.month && today.day >= birthday.day);
	return today.year - birthday.year - (hasHadBirthday ? 0 : 1);
}
