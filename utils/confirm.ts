import type { ButtonInteraction, Message, RepliableInteraction } from "discord.js";
import { ButtonBuilder, ButtonStyle, ComponentType, MessageFlags } from "discord.js";
import { Row } from "./components.js";
import { Info, Warn } from "./embeds.js";

export const CONFIRM_BUTTON_ID = "confirm";
const DEFAULT_TIMEOUT_MS = 30 * 1000;

type ConfirmOptions = {
	question: string;
	confirmLabel: string;
	confirmEmoji?: string;
	confirmStyle?: ButtonStyle.Danger | ButtonStyle.Primary | ButtonStyle.Success;
	cancelLabel?: string;
	nothingDone?: string; // "Nothing was deleted."
	timeoutMs?: number;
};

/** Gives the press on the confirm button, which still has to be answered */
export async function AskToConfirm(interaction: RepliableInteraction, options: ConfirmOptions): Promise<ButtonInteraction | null> {
	const yesId = `${CONFIRM_BUTTON_ID}:yes:${interaction.id}`;
	const buttons = Row(
		new ButtonBuilder()
			.setCustomId(yesId)
			.setLabel(options.confirmLabel)
			.setEmoji(options.confirmEmoji ?? "✅")
			.setStyle(options.confirmStyle ?? ButtonStyle.Danger),
		new ButtonBuilder()
			.setCustomId(`${CONFIRM_BUTTON_ID}:no:${interaction.id}`)
			.setLabel(options.cancelLabel ?? "Cancel")
			.setEmoji("✖️")
			.setStyle(ButtonStyle.Secondary),
	);

	const ask = { ...Warn(options.question), components: [buttons] };
	let question: Message;
	if (interaction.deferred || interaction.replied) {
		question = await interaction.editReply(ask);
	} else {
		await interaction.reply({ ...ask, flags: MessageFlags.Ephemeral });
		question = await interaction.fetchReply();
	}

	const nothingDone = options.nothingDone ? ` ${options.nothingDone}` : "";
	let pressed: ButtonInteraction;
	try {
		pressed = await question.awaitMessageComponent({
			componentType: ComponentType.Button,
			time: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			filter: (press) => press.user.id === interaction.user.id,
		});
	} catch {
		await interaction.editReply(Info(`Timed out.${nothingDone}`)).catch(() => null);
		return null;
	}

	if (pressed.customId !== yesId) {
		await pressed.update(Info(`Cancelled.${nothingDone}`));
		return null;
	}
	return pressed;
}
