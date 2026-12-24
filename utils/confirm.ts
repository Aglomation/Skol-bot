import type { ButtonInteraction, RepliableInteraction } from "discord.js";
import { ButtonBuilder, ButtonStyle, ComponentType, MessageFlags } from "discord.js";
import { Row } from "./components.js";
import { Info, Warn } from "./embeds.js";

export const CONFIRM_BUTTON_ID = "confirm";
const TIMEOUT_MS = 30 * 1000;

type ConfirmOptions = {
	question: string;
	confirmLabel: string;
	confirmEmoji: string;
	confirmStyle?: ButtonStyle.Danger | ButtonStyle.Primary | ButtonStyle.Success;
	nothingDone: string; // "Nothing was deleted."
};

/** Gives the press on the confirm button, which still has to be answered */
export async function AskToConfirm(interaction: RepliableInteraction, options: ConfirmOptions): Promise<ButtonInteraction | null> {
	const yesId = `${CONFIRM_BUTTON_ID}:yes`;
	const buttons = Row(
		new ButtonBuilder()
			.setCustomId(yesId)
			.setLabel(options.confirmLabel)
			.setEmoji(options.confirmEmoji)
			.setStyle(options.confirmStyle ?? ButtonStyle.Danger),
		new ButtonBuilder()
			.setCustomId(`${CONFIRM_BUTTON_ID}:no`)
			.setLabel("Cancel")
			.setEmoji("✖️")
			.setStyle(ButtonStyle.Secondary),
	);

	await interaction.reply({ ...Warn(options.question), components: [buttons], flags: MessageFlags.Ephemeral });
	const question = await interaction.fetchReply();

	let pressed: ButtonInteraction;
	try {
		pressed = await question.awaitMessageComponent({ componentType: ComponentType.Button, time: TIMEOUT_MS });
	} catch {
		await interaction.editReply(Info(`Timed out. ${options.nothingDone}`)).catch(() => null);
		return null;
	}

	if (pressed.customId !== yesId) {
		await pressed.update(Info(`Cancelled. ${options.nothingDone}`));
		return null;
	}
	return pressed;
}
