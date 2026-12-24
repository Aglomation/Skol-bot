import { randomInt } from "node:crypto";
import type { Client, GuildMember, Message } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Row } from "../../utils/components.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { COLORS, Fail, Ok, Warn } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";
import { SendDirectMessage } from "../../utils/modDm.js";
import { FindByValue, GetProfile, PROFILE_DUPLICATE, UpdateProfile } from "../../utils/profileManager.js";
import { IsSchoolEmail, MaskEmail } from "../emails.js";
import { YEARS } from "./options.js";
import type { Answers } from "./roles.js";
import { CompleteVerification, GiveVerifiedRoles, ROLES_FAILED_TEXT, SaveAnswers } from "./roles.js";

const FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdiCU7923760A1fP07hDDfgcrvUxUUQFd_yWAdXggellFVW9w/viewform?usp=pp_url&entry.952629899=";

const CODE_CHARACTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const CODE_LENGTH = 5;
const CODE_ATTEMPTS = 5;

const FormButton = (code: string, label: string): ButtonBuilder =>
	new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(`${FORM_URL}${code}`);

const MakeCode = (): string => Array.from({ length: CODE_LENGTH }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join("");

async function CreateCode(member: GuildMember): Promise<string | null> {
	for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
		const code = MakeCode();
		const problem = await UpdateProfile(member.id, member.guild.id, { verifycode: code });
		if (problem === null) return code;
		if (problem !== PROFILE_DUPLICATE) return null;
	}
	return null;
}

function BuildFormMessage(code: string, alumni: boolean) {
	const text = alumni
		? "**Tagit studenten** utan skolmail? Svara **Ja** i formuläret och skicka bevis, en moderator verifierar dig.\n" +
			"**Går du kvar?** Logga in med ditt **@*lbs.se**-konto och svara **Nej**."
		: "Logga in med ditt **@*lbs.se**-konto i webbläsaren först.";

	const embed = new EmbedBuilder()
		.setColor(COLORS.warning)
		.setTitle(alumni ? "Verifiering för alumner" : "⚠️ Viktigt")
		.setDescription(`${text}\n\nDin kod: \`${code}\``);

	return { content: "", embeds: [embed], components: [Row(FormButton(code, "Gå till formuläret"))] };
}

async function RestoreRoles(member: GuildMember, email: string, answers: Answers) {
	const { verified, answered } = await GiveVerifiedRoles(member, email, answers);
	if (!verified) return Fail(ROLES_FAILED_TEXT);

	const text = `Kopplad till **${email}**.`;
	return answered ? Ok(text, "Verifierad") : Warn(`${text}\n-# Kunde inte ge dig alla roller, testa \`/roles all\` eller skapa en ticket.`, "Verifierad");
}

export async function FinishVerify(interaction: GuildSelectInteraction | GuildButtonInteraction, answers: Answers): Promise<void> {
	const member = interaction.member;
	const profile = await GetProfile(member.id, member.guild.id);
	if (profile?.email) {
		await interaction.editReply(await RestoreRoles(member, profile.email, answers));
		return;
	}

	const code = profile?.verifycode ?? (await CreateCode(member));
	if (!code) {
		await interaction.editReply(Fail("Kunde inte uppdatera din profil, försök igen."));
		return;
	}

	SaveAnswers(member, answers);
	const alumni = YEARS.some((option) => option.alumni && answers.year?.includes(option.key));
	await interaction.editReply(BuildFormMessage(code, alumni));
}

// the form posts its answers here with a webhook, in a staff channel of the official server
const FORM_CHANNEL_ID = "1498837870876688434";
const FORM_WEBHOOK_ID = "1498837897527431188";

type Refusal = { title: string; reason: string; question: string; button?: ButtonBuilder };

async function TellRefused(member: GuildMember, { title, reason, question, button }: Refusal): Promise<void> {
	const supportChannel = await GetServerConfig(member.guild.id, "supportChannel");
	const help = supportChannel ? `\n-# ${question} Skapa en ticket i <#${supportChannel}>.` : "";
	const embed = new EmbedBuilder().setColor(COLORS.error).setTitle(title).setDescription(`${reason}${help}`);
	await SendDirectMessage(member.user, embed, button ? [Row(button)] : []);
}

async function VerifyFromForm(client: Client, answer: string): Promise<Problem | null> {
	// "name@lbs.se$$ab12c", a phone can make the first letter of both big
	const [email, code] = answer.replace(/\s+/g, "").toLowerCase().split("$$");
	if (!email || !code) return "Invalid formatting, didn't include two parts split by $$";

	const profile = await FindByValue("verifycode", code);
	if (!profile) return "Invalid verification code.";
	if (profile.email) return `This user already has an email tied to their account.\n[${MaskEmail(profile.email)}]`;

	const guild = client.guilds.cache.get(profile.serverId);
	const member = (await guild?.members.fetch(profile.discordId).catch(() => null)) ?? null;

	if (!IsSchoolEmail(email)) {
		const reason = email.includes("+")
			? `\`${email}\` innehåller ett +, använd mailen utan + och försök igen.`
			: `\`${email}\` slutar inte på **@lbs.se**, byt konto och försök igen.`;
		if (member) await TellRefused(member, { title: "Ogiltig LBS-mail", reason, question: "Problem?", button: FormButton(code, "Försök igen") });
		return `Sending dm to <@${profile.discordId}> about invalid email`;
	}

	const problem = await UpdateProfile(profile.discordId, profile.serverId, { email });
	if (problem === PROFILE_DUPLICATE) {
		const reason = "Mailen är redan kopplad till ett annat Discord-konto.";
		if (member) await TellRefused(member, { title: "Mailen används redan", reason, question: "Ditt gamla konto?" });
		return `This email is already linked to another account.\n[${MaskEmail(email)}]`;
	}
	if (problem !== null) return "Could not save the email, check the console.";

	if (!member) return "The email was saved, but the user isn't in the server so no roles were given.";

	const completed = await CompleteVerification(member, email);
	return completed
		? null
		: "The email was saved, but I couldn't give the roles (check that my role is above them). The user can press the verify button again to get them.";
}

export async function HandleFormAnswer(message: Message): Promise<void> {
	if (message.channelId !== FORM_CHANNEL_ID || message.webhookId !== FORM_WEBHOOK_ID) return;

	try {
		const problem = await VerifyFromForm(message.client, message.content);
		await (problem ? message.reply(problem) : message.delete()).catch(() => null);
	} catch (error) {
		console.error("Could not handle an answer of the verification form:", SafeError(error));
	}
}
