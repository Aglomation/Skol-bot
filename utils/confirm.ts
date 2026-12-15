import type { ButtonInteraction, Message, RepliableInteraction } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, MessageFlags } from "discord.js";
import { Info, Warn } from "./embeds.js";

// the router lets buttons with this prefix through, the one that asked waits for them itself
export const CONFIRM_BUTTON_ID = "confirm";
const DEFAULT_TIMEOUT_MS = 30 * 1000;

export type ConfirmOptions = {
	// the warning, shown above the buttons
	question: string;
	confirmLabel: string;
	confirmEmoji?: string;
	// red for things that can't be undone, the default
	confirmStyle?: ButtonStyle.Danger | ButtonStyle.Primary | ButtonStyle.Success;
	cancelLabel?: string;
	// shown after cancel or no answer, like "nothing was deleted"
	nothingDone?: string;
	timeoutMs?: number;
};

/**
 * Asks "are you sure" privately, with a confirm and a cancel button only the one who asked can press
 * Works with a fresh or a deferred interaction (a deferred one should be ephemeral)
 * @returns The press of the confirm button, still to be answered (update it), or null if they cancelled or didn't answer in time
 */
export async function AskToConfirm(interaction: RepliableInteraction, options: ConfirmOptions): Promise<ButtonInteraction | null> {
	const yesId = `${CONFIRM_BUTTON_ID}:yes:${interaction.id}`;
	const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(yesId)
			.setLabel(options.confirmLabel)
			.setEmoji(options.confirmEmoji ?? "☑️")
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
		await interaction.editReply({ ...Info(`Timed out.${nothingDone}`), components: [] }).catch(() => null);
		return null;
	}

	if (pressed.customId !== yesId) {
		await pressed.update({ ...Info(`Cancelled.${nothingDone}`), components: [] });
		return null;
	}
	return pressed;
}
