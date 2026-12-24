// no + allowed, that is an alias of another address
export const IsEmail = (email: string): boolean => /^[^\s@+]+@[^\s@+]+\.[^\s@+]+$/.test(email);

export const IsSchoolEmail = (email: string): boolean => IsEmail(email) && /@(?:[a-z0-9-]+\.)*(?:lbs\.se|dbgy\.se|learnet\.se)$/i.test(email);

export function IsTeacherEmail(email: string): boolean {
	const lower = email.toLowerCase();
	return lower.endsWith("@ga.lbs.se") || lower.endsWith("@lbs.se");
}

export function MaskEmail(email: string): string {
	const [name, domain] = email.split("@");
	return `${name[0]}***@${domain}`;
}