import type { GuildMember } from "discord.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { DAY_MS } from "../../utils/duration.js";
import { Notice } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";
import { ExpiringMap } from "../../utils/expiringMap.js";
import { ChangeRoles } from "../../utils/memberUtils.js";
import { SendDirectMessage } from "../../utils/modDm.js";
import { IsTeacherEmail } from "../emails.js";
import type { VerifyOption, VerifyStep } from "./options.js";
import { QUESTIONS } from "./options.js";

export const ROLES_FAILED_TEXT = "Kunde inte ge dig rollerna.\n-# Skapa en ticket så fixar staff det.";

// an empty list takes away the roles of that question, a missing question leaves them alone
export type Answers = Partial<Record<VerifyStep, string[]>>;

// never saved in the database, for privacy
const pendingAnswers = ExpiringMap<Answers>(7 * DAY_MS);

const MemberKey = (member: GuildMember) => `${member.guild.id}:${member.id}`;

export const SaveAnswers = (member: GuildMember, answers: Answers): void => pendingAnswers.Save(MemberKey(member), answers);

const RoleIds = (options: VerifyOption[]): string[] => options.flatMap(({ roleId }) => roleId ?? []);

export async function GiveAnswerRoles(member: GuildMember, answers: Answers): Promise<boolean> {
	const add: string[] = [];
	const remove: string[] = [];

	for (const [step, keys] of Object.entries(answers)) {
		const { options, separatorRoleId } = QUESTIONS[step as VerifyStep];
		const picked = RoleIds(options.filter((option) => keys.includes(option.key)));
		add.push(...picked);
		remove.push(...RoleIds(options).filter((id) => !picked.includes(id)));
		(picked.length > 0 ? add : remove).push(separatorRoleId);
	}

	const Exists = (id: string) => member.guild.roles.cache.has(id);

	try {
		await ChangeRoles(member, { add: add.filter(Exists), remove: remove.filter(Exists) });
		return true;
	} catch (error) {
		console.error("Could not give the verify roles:", SafeError(error));
		return false;
	}
}

async function GiveConfigRole(member: GuildMember, key: "verifiedRoleId" | "teacherRoleId"): Promise<void> {
	const roleId = await GetServerConfig(member.guild.id, key);
	if (roleId) await member.roles.add(roleId);
}

export async function GiveVerifiedRoles(member: GuildMember, email: string, answers: Answers): Promise<{ verified: boolean; answered: boolean }> {
	let answered = false;
	try {
		await GiveConfigRole(member, "verifiedRoleId");
		answered = await GiveAnswerRoles(member, answers);
		if (IsTeacherEmail(email)) await GiveConfigRole(member, "teacherRoleId");
		return { verified: true, answered };
	} catch (error) {
		console.error("Could not give the verified or teacher role:", SafeError(error));
		return { verified: false, answered };
	}
}

// the verify channel is hidden as soon as they get the role, so a reply there is never seen
export async function SendVerifiedDm(member: GuildMember, answers: Answers | null, answered: boolean): Promise<void> {
	let embed = Notice("success", "Välkommen in! Vill du ha en färg på ditt namn? Skriv `/roles color` i servern.", "Du är verifierad");
	if (!answers) {
		embed = Notice("warning", "Du är verifierad. Välj stad, klass och år med `/roles all`.\n-# Dina svar från förut finns inte kvar.", "Välj dina roller");
	} else if (!answered) {
		embed = Notice("warning", "Du är verifierad, men jag kunde inte ge dig alla roller.\n-# Testa `/roles all`, funkar det inte så skapa en ticket.", "Välj dina roller");
	}
	await SendDirectMessage(member.user, embed);
}

export async function CompleteVerification(member: GuildMember, email: string): Promise<boolean> {
	const answers = pendingAnswers.Get(MemberKey(member));
	const { verified, answered } = await GiveVerifiedRoles(member, email, answers ?? {});
	if (!verified) return false;
	pendingAnswers.Forget(MemberKey(member));

	await SendVerifiedDm(member, answers, answered);
	return true;
}

export async function RemoveVerifiedRoles(member: GuildMember): Promise<boolean> {
	const roleIds = [await GetServerConfig(member.guild.id, "verifiedRoleId"), await GetServerConfig(member.guild.id, "teacherRoleId")];
	try {
		await ChangeRoles(member, { remove: roleIds.filter((id) => id !== null) });
		return true;
	} catch (error) {
		console.error("Could not remove the verified roles:", SafeError(error));
		return false;
	}
}
