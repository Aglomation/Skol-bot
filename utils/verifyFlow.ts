import type { ButtonInteraction, GuildMember, StringSelectMenuInteraction } from "discord.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	StringSelectMenuBuilder,
} from "discord.js";
import { GetServerConfig } from "./configManager.js";
import { IsTeacherEmail } from "./emails.js";
import { COLORS, Fail, Notice, Ok } from "./embeds.js";
import { GetProfile, PROFILE_DUPLICATE, UpdateProfile } from "./profileManager.js";
import type { VerifyOption } from "./verifyOptions.js";
import { CITIES, CLASSES, PRONOUNS, ROLE_GROUPS, YEARS } from "./verifyOptions.js";

export const FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdiCU7923760A1fP07hDDfgcrvUxUUQFd_yWAdXggellFVW9w/viewform?usp=pp_url&entry.952629899=";

// 36 ^ 5 = 60_466_176 possible codes
const CODE_LENGTH = 5;
const CODE_ATTEMPTS = 5;

const ROLES_FAILED = "Jag kunde inte ge dig rollerna, kontakta en administratör.";

export type VerifyStep = "city" | "class" | "year" | "pronouns";

const STEP_ORDER: VerifyStep[] = ["city", "class", "year", "pronouns"];

const STEPS: Record<VerifyStep, { question: string; placeholder: string; options: VerifyOption[] }> = {
	city: { question: "Vilken stad går du i?", placeholder: "Välj din stad", options: CITIES },
	class: { question: "Vilken klass läser du?", placeholder: "Välj din klass", options: CLASSES },
	year: { question: "Vilket år går du i?", placeholder: "Välj ditt år", options: YEARS },
	pronouns: { question: "Vilka pronomen vill du använda? Du kan välja flera.", placeholder: "Välj pronomen", options: PRONOUNS },
};

// The answers are only kept in memory, never in the database for privacy
// they get cleared when it restarts or after a week
export type PendingRoles = { roleIds: string[]; asked: number[] };

const PENDING_TIME = 7 * 24 * 60 * 60 * 1000;
const pendingAnswers = new Map<string, PendingRoles & { expires: number }>();
const PendingKey = (guildId: string, userId: string) => `${guildId}:${userId}`;

function SavePendingRoles(guildId: string, userId: string, pending: PendingRoles): void {
	// clean out the old ones so the map doesnt just grow
	for (const [key, value] of pendingAnswers) {
		if (value.expires < Date.now()) pendingAnswers.delete(key);
	}
	pendingAnswers.set(PendingKey(guildId, userId), { ...pending, expires: Date.now() + PENDING_TIME });
}

/**
 * Gets the saved answers and removes them from memory
 * @returns null if they never answered or the bot was restarted
 */
export function TakePendingRoles(guildId: string, userId: string): PendingRoles | null {
	const key = PendingKey(guildId, userId);
	const pending = pendingAnswers.get(key);
	pendingAnswers.delete(key);
	if (!pending || pending.expires < Date.now()) return null;
	return { roleIds: pending.roleIds, asked: pending.asked };
}

// a DM about their roles after verifying, their DMs might be closed so a failure is ignored
async function SendRolesWarning(member: GuildMember, text: string): Promise<void> {
	await member.send({ embeds: [Notice("warning", text, "Välj dina roller")] }).catch(() => null);
}

/**
 * For when they got verified but their answers are gone, tells them how to pick the roles again
 */
export async function NotifyNoRoleAnswers(member: GuildMember): Promise<void> {
	await SendRolesWarning(
		member,
		"Du är verifierad! Dina val av roller sparas inte (integritet) och försvann vid en omstart av boten, skapa en support-ticket.",
	);
}

/**
 * For when they got verified but some of their roles couldn't be given (the bots role is probably too low)
 */
async function NotifyRolesFailed(member: GuildMember): Promise<void> {
	await SendRolesWarning(member, "Du är verifierad! Jag kunde inte ge dig alla roller, använd `/roles all` eller skapa en support-ticket.");
}

// the index of each group in ROLE_GROUPS
const GROUP_PRONOUNS = 3;
// city, class and year are always asked, pronouns can be skipped
const ALWAYS_ASKED = [0, 1, 2];

function GenerateRandomString(length: number) {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
	let result = "";
	for (let i = 0; i < length; i++) {
		const randomIndex = Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / (2 ** 32 / chars.length));
		result += chars[randomIndex];
	}
	return result;
}

/**
 * Makes the message for one of the questions
 * The answers so far are saved in the custom ids so nothing has to be kept in memory
 * @param state The keys of the earlier answers, in order
 * @param mode verify is for new members, roles is for members that are already verified (/roles)
 * @param pronounsOnly the /roles pronouns version, just the pronoun question with a button to remove them
 */
export function BuildStep(step: VerifyStep, state: string[], mode: "verify" | "roles" = "verify", pronounsOnly = false) {
	const info = STEPS[step];

	const menu = new StringSelectMenuBuilder()
		.setCustomId([`${mode}select`, step, ...state].join(":"))
		.setPlaceholder(info.placeholder)
		.addOptions(info.options.map((option) => ({ label: option.label, value: option.key })));

	// pronouns can be more than one
	if (step === "pronouns") menu.setMinValues(1).setMaxValues(info.options.length);

	const embed = new EmbedBuilder()
		.setTitle(
			pronounsOnly
				? "Pronomen"
				: `${mode === "verify" ? "Verifiering" : "Ändra roller"} · ${STEP_ORDER.indexOf(step) + 1}/${STEP_ORDER.length}`,
		)
		.setDescription(info.question + (pronounsOnly ? "\n-# Ersätter dina nuvarande pronomen." : ""))
		.setColor(COLORS.sky);

	const rows: ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] = [
		new ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>().addComponents(menu),
	];

	if (step === "pronouns") {
		const skip = new ButtonBuilder()
			.setCustomId(pronounsOnly ? "rolesskip:clear" : [`${mode}skip`, ...state].join(":"))
			.setLabel(pronounsOnly ? "Ta bort mina pronomen" : "Hoppa över")
			.setEmoji(pronounsOnly ? "🗑️" : "⏭️")
			.setStyle(ButtonStyle.Secondary);
		rows.push(new ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>().addComponents(skip));
	}

	return { embeds: [embed], components: rows };
}

/**
 * Turns the keys they picked into role ids
 */
function ResolveRoles(cityKey: string, classKey: string, yearKey: string, pronounKeys: string[]): string[] {
	const picks: [VerifyOption[], string[]][] = [
		[CITIES, [cityKey]],
		[CLASSES, [classKey]],
		[YEARS, [yearKey]],
		[PRONOUNS, pronounKeys],
	];

	const roleIds: string[] = [];
	for (const [options, keys] of picks) {
		for (const key of keys) {
			const roleId = options.find((option) => option.key === key)?.roleId;
			if (roleId) roleIds.push(roleId);
		}
	}
	return roleIds;
}

/**
 * Gives the city, class, year and pronoun roles
 * Only roles from the verify lists are touched, and picking a new one in a group replaces the old one
 * @param asked The groups they answered (index in ROLE_GROUPS), an answered group with no role (like class Annat) is cleared
 * @returns false if the roles couldn't be given (the bots role is probably too low)
 */
export async function ApplyVerifyRoles(member: GuildMember, roleIds: string[], asked: number[] = []): Promise<boolean> {
	const add: string[] = [];
	const remove: string[] = [];

	ROLE_GROUPS.forEach((group, index) => {
		const chosen = group.options
			.map((option) => option.roleId)
			.filter((id): id is string => !!id && roleIds.includes(id));

		// nothing picked in this group and it wasn't asked, leave what they already have
		if (chosen.length === 0 && !asked.includes(index)) return;

		for (const option of group.options) {
			if (!option.roleId) continue;
			if (chosen.includes(option.roleId)) add.push(option.roleId);
			else if (member.roles.cache.has(option.roleId)) remove.push(option.roleId);
		}

		if (chosen.length > 0) add.push(group.separator);
		else if (member.roles.cache.has(group.separator)) remove.push(group.separator);
	});

	// skip roles that were deleted from the server
	const exists = (id: string) => member.guild.roles.cache.has(id);

	try {
		const toRemove = remove.filter(exists);
		if (toRemove.length > 0) await member.roles.remove(toRemove);
		const toAdd = add.filter(exists);
		if (toAdd.length > 0) await member.roles.add(toAdd);
		return true;
	} catch (error) {
		console.error("Could not give the verify roles:", error);
		return false;
	}
}

function AskedGroups(pronounKeys: string[]): number[] {
	return pronounKeys.length > 0 ? [...ALWAYS_ASKED, GROUP_PRONOUNS] : [...ALWAYS_ASKED];
}

/**
 * Makes sure it's a verified member, for the /roles command
 */
async function GetVerifiedMember(interaction: StringSelectMenuInteraction | ButtonInteraction): Promise<GuildMember | null> {
	if (!interaction.guild) return null;
	const member = interaction.member as GuildMember | null;
	const verifiedRoleId = await GetServerConfig(interaction.guild.id, "verifiedRoleId");

	if (!member || !verifiedRoleId || !member.roles.cache.has(verifiedRoleId)) {
		await interaction.update({ ...Fail("Du måste vara verifierad för att ändra dina roller."), components: [] });
		return null;
	}
	return member;
}

/**
 * The end of /roles all, gives the roles straight away (they are already verified)
 */
export async function FinishRoles(
	interaction: StringSelectMenuInteraction | ButtonInteraction,
	cityKey: string,
	classKey: string,
	yearKey: string,
	pronounKeys: string[],
): Promise<void> {
	const member = await GetVerifiedMember(interaction);
	if (!member) return;

	const success = await ApplyVerifyRoles(member, ResolveRoles(cityKey, classKey, yearKey, pronounKeys), AskedGroups(pronounKeys));

	await interaction.update({
		...(success ? Ok("Dina roller är uppdaterade.") : Fail(ROLES_FAILED)),
		components: [],
	});
}

/**
 * The end of /roles pronouns, no keys removes all of their pronouns
 */
export async function SetPronouns(
	interaction: StringSelectMenuInteraction | ButtonInteraction,
	pronounKeys: string[],
): Promise<void> {
	const member = await GetVerifiedMember(interaction);
	if (!member) return;

	const roleIds = ResolveRoles("", "", "", pronounKeys);
	const success = await ApplyVerifyRoles(member, roleIds, [GROUP_PRONOUNS]);

	await interaction.update({
		...(success
			? Ok(pronounKeys.length > 0 ? "Dina pronomen är uppdaterade." : "Dina pronomen är borttagna.")
			: Fail(ROLES_FAILED)),
		components: [],
	});
}

/**
 * Gives the verified role of the server, throws if it couldn't be given
 */
async function GiveVerifiedRole(member: GuildMember): Promise<void> {
	const verifiedRoleId = await GetServerConfig(member.guild.id, "verifiedRoleId");
	const verifiedRole = verifiedRoleId ? member.guild.roles.cache.get(verifiedRoleId) : undefined;
	if (verifiedRole) await member.roles.add(verifiedRole);
}

/**
 * Gives the teacher role if the email is one of a teacher
 */
async function GiveTeacherRole(member: GuildMember, email: string): Promise<void> {
	if (!IsTeacherEmail(email)) return;

	const teacherRoleId = await GetServerConfig(member.guild.id, "teacherRoleId");
	const teacherRole = teacherRoleId ? member.guild.roles.cache.get(teacherRoleId) : undefined;
	if (teacherRole) await member.roles.add(teacherRole);
}

/**
 * Gives a member everything they get for verifying: the verified role, the roles from the verify questions and the teacher role for teachers
 * Used when the form comes in (messageCreate) and by /admin verify manual
 * @returns false if the verified or teacher role couldn't be given (the bots role is probably too low)
 */
export async function CompleteVerification(member: GuildMember, email: string): Promise<boolean> {
	try {
		await GiveVerifiedRole(member);
	} catch (error) {
		console.error("Could not give the verified role:", error);
		return false;
	}

	// city, class, year and pronouns from the verify questions, if they are gone the member gets told to pick them again
	const pending = TakePendingRoles(member.guild.id, member.id);
	if (pending) {
		if (!(await ApplyVerifyRoles(member, pending.roleIds, pending.asked))) await NotifyRolesFailed(member);
	} else {
		await NotifyNoRoleAnswers(member);
	}

	// Gives the teacher role automatically to teachers
	try {
		await GiveTeacherRole(member, email);
	} catch (error) {
		console.error("Could not give the teacher role:", error);
		return false;
	}

	return true;
}

/**
 * Called after the last question, saves the answers with the verify code and shows the form
 * If they already have an email they are verified straight away
 */
export async function FinishVerify(
	interaction: StringSelectMenuInteraction | ButtonInteraction,
	cityKey: string,
	classKey: string,
	yearKey: string,
	pronounKeys: string[],
): Promise<void> {
	if (!interaction.guild) return;

	const roleIds = ResolveRoles(cityKey, classKey, yearKey, pronounKeys);
	const asked = AskedGroups(pronounKeys);
	const alumni = YEARS.find((option) => option.key === yearKey)?.alumni ?? false;
	const profile = await GetProfile(interaction.user.id, interaction.guild.id);

	// already verified with an email, they only needed the roles
	if (profile?.email) {
		const member = interaction.member as GuildMember | null;
		if (!member) return;

		await GiveVerifiedRole(member);
		const rolesGiven = await ApplyVerifyRoles(member, roleIds, asked);

		// a teacher that left and came back gets the teacher role again, same as when they first verified
		await GiveTeacherRole(member, profile.email);

		await interaction.update({
			...Ok(
				`Kopplad till **${profile.email}**.` +
					(rolesGiven ? "" : "\n⚠️ Kunde inte ge alla dina roller, använd `/roles all` eller skapa en ticket."),
				"Verifierad",
			),
			components: [],
		});
		return;
	}

	// a new code is only made if they don't have one already, a code someone else has is tried again
	let verificationCode = profile?.verifycode ?? null;
	if (!verificationCode) {
		for (let attempt = 0; attempt < CODE_ATTEMPTS && !verificationCode; attempt++) {
			const code = GenerateRandomString(CODE_LENGTH);
			const updateResult = await UpdateProfile(interaction.user.id, interaction.guild.id, { verifycode: code });

			if (updateResult === null) verificationCode = code;
			else if (updateResult !== PROFILE_DUPLICATE) break;
		}

		if (!verificationCode) {
			await interaction.update({ ...Fail("Kunde inte uppdatera din profil, försök igen."), components: [] });
			return;
		}
	}

	// the answers stay in memory until the form verifies them
	SavePendingRoles(interaction.guild.id, interaction.user.id, { roleIds, asked });

	const embed = alumni
		? new EmbedBuilder()
			.setTitle("🎓 Verifiering för alumner")
			.setDescription(
				`**Tagit studenten** utan skolmail? Svara **Ja** i formuläret och skicka bevis, en moderator verifierar dig.\n` +
				`**Går du kvar?** Logga in med ditt **@*lbs.se**-konto och svara **Nej**.\n\n` +
				`Din kod: \`${verificationCode}\``,
			)
			.setColor(COLORS.warning)
		: new EmbedBuilder()
			.setTitle("⚠️ Viktigt")
			.setDescription(
				`Webbläsaren måste vara inloggad på ditt **@*lbs.se**-konto.\n\n` +
				`Din kod: \`${verificationCode}\``,
			)
			.setColor(COLORS.warning);

	const formLinkButton = new ButtonBuilder()
		.setLabel("Gå till formuläret")
		.setEmoji("📝")
		.setStyle(ButtonStyle.Link)
		.setURL(`${FORM_URL}${verificationCode}`);

	await interaction.update({
		content: "",
		embeds: [embed],
		components: [new ActionRowBuilder<ButtonBuilder>().addComponents(formLinkButton)],
	});
}
