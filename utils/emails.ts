// the length of the email column in the database
const MAX_EMAIL_LENGTH = 255;

/**
 * Looks like an email, nothing more
 */
export function IsEmail(email: string): boolean {
	return email.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * An email of the school, subdomains count too
 * A + in it is an alias of another address, so it doesn't count
 */
export function IsSchoolEmail(email: string): boolean {
	return email.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@(?:[a-z0-9-]+\.)*(?:lbs\.se|dbgy\.se|learnet\.se)$/i.test(email) && !email.includes("+");
}

/**
 * Teachers get their role from their email
 */
export function IsTeacherEmail(email: string): boolean {
	const lower = email.toLowerCase();
	return lower.endsWith("@ga.lbs.se") || lower.endsWith("@lbs.se");
}
