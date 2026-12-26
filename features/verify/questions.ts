import type { ActionRowBuilder } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from "discord.js";
import { Row } from "../../utils/components.js";
import { COLORS, Fail, Ok } from "../../utils/embeds.js";
import { CheckVerified } from "../../utils/permissions.js";
import { FinishVerify } from "./form.js";
import type { VerifyStep } from "./options.js";
import { QUESTIONS } from "./options.js";
import type { Answers } from "./roles.js";
import { GiveAnswerRoles, ROLES_FAILED_TEXT } from "./roles.js";

type Mode = "verify" | "roles";

const STEPS = Object.keys(QUESTIONS) as VerifyStep[];
const CLEAR = "clear";

export function BuildStep(step: VerifyStep, earlierAnswers: string[], mode: Mode) {
	const { question, note, placeholder, options } = QUESTIONS[step];
	const onlyPronouns = step === "pronouns" && earlierAnswers.length === 0;

	const menu = new StringSelectMenuBuilder()
		.setCustomId([`${mode}select`, step, ...earlierAnswers].join(":"))
		.setPlaceholder(placeholder)
		.addOptions(options.map(({ key, label, alumni }) => ({ label: alumni ? `${label} (har slutat)` : label, value: key })));
	const rows: ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] = [Row(menu)];

	if (step === "pronouns") {
		menu.setMaxValues(options.length);
		rows.push(
			Row(
				new ButtonBuilder()
					.setCustomId([`${mode}skip`, ...(onlyPronouns ? [CLEAR] : earlierAnswers)].join(":"))
					.setLabel(onlyPronouns ? "Ta bort mina pronomen" : "Hoppa över")
					.setStyle(ButtonStyle.Secondary),
			),
		);
	}

	const title = `${mode === "verify" ? "Verifiering" : "Ändra roller"} · ${STEPS.indexOf(step) + 1}/${STEPS.length}`;
	const shownNote = onlyPronouns ? "Ersätter dina nuvarande pronomen." : note;
	const embed = new EmbedBuilder()
		.setTitle(onlyPronouns ? "Pronomen" : title)
		.setDescription(shownNote ? `${question}\n-# ${shownNote}` : question)
		.setColor(COLORS.sky);

	return { embeds: [embed], components: rows };
}

export async function AnswerQuestion(interaction: GuildSelectInteraction, mode: Mode): Promise<void> {
	const [, step, ...earlierAnswers] = interaction.customId.split(":");
	if (step === "pronouns") {
		await Finish(interaction, mode, earlierAnswers, interaction.values);
		return;
	}

	const next = STEPS[STEPS.indexOf(step as VerifyStep) + 1];
	await interaction.update(BuildStep(next, [...earlierAnswers, interaction.values[0]], mode));
}

export async function SkipPronouns(interaction: GuildButtonInteraction, mode: Mode): Promise<void> {
	const [, ...earlierAnswers] = interaction.customId.split(":");
	await Finish(interaction, mode, earlierAnswers[0] === CLEAR ? [] : earlierAnswers, []);
}

async function Finish(interaction: GuildSelectInteraction | GuildButtonInteraction, mode: Mode, earlierAnswers: string[], pronouns: string[]): Promise<void> {
	await interaction.deferUpdate();

	if (earlierAnswers.length === 0) {
		await UpdateRoles(interaction, { pronouns }, pronouns.length > 0 ? "Dina pronomen är uppdaterade." : "Dina pronomen är borttagna.");
		return;
	}

	const [city, schoolClass, year] = earlierAnswers;
	const answers: Answers = { city: [city], class: [schoolClass], year: [year], ...(pronouns.length > 0 ? { pronouns } : {}) };
	if (mode === "verify") await FinishVerify(interaction, answers);
	else await UpdateRoles(interaction, answers, "Dina roller är uppdaterade.");
}

async function UpdateRoles(interaction: GuildSelectInteraction | GuildButtonInteraction, answers: Answers, done: string): Promise<void> {
	if (!(await CheckVerified(interaction))) return;
	const given = await GiveAnswerRoles(interaction.member, answers);
	await interaction.editReply(given ? Ok(done) : Fail(ROLES_FAILED_TEXT));
}
