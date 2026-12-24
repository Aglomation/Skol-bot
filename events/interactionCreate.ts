import type { AutocompleteInteraction, Client, Interaction, RepliableInteraction } from "discord.js";
import { DiscordAPIError, Events, MessageFlags, RESTJSONErrorCodes } from "discord.js";
import { CONFIRM_BUTTON_ID } from "../utils/confirm.js";
import { Fail } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";
import { Respond } from "../utils/respond.js";

const COLLECTOR_BUTTONS = [CONFIRM_BUTTON_ID, "modprev", "modnext"];

async function Run<T extends RepliableInteraction>(interaction: T, name: string, handler: { execute(interaction: NoInfer<T>): Promise<void> } | undefined): Promise<void> {
	if (!handler) {
		console.warn(`[Warning] Nothing handles ${name}.`);
		await Respond(interaction, Fail("That no longer exists, Discord will remove it soon.")).catch(() => null);
		return;
	}

	try {
		await handler.execute(interaction);
	} catch (error) {
		console.error(`[Error] Running ${name}:`, SafeError(error));
		await AnswerError(interaction).catch(() => null);
	}
}

async function AnswerError(interaction: RepliableInteraction): Promise<void> {
	const answer = Fail("Something went wrong, try again.");
	// ephemeral is still null after deferUpdate, then editing the "reply" would change the message the button is on
	const answered = interaction.replied || (interaction.deferred && interaction.ephemeral === null);
	if (answered) await interaction.followUp({ ...answer, flags: MessageFlags.Ephemeral });
	else await Respond(interaction, answer);
}

async function RunAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
	try {
		await interaction.client.commands.get(interaction.commandName)?.autocomplete?.(interaction);
	} catch (error) {
		// the choices came too late, they already typed on and got a newer list
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownInteraction) return;
		console.error(`[Error] Running the autocomplete of ${interaction.commandName}:`, SafeError(error));
	}
}

export default {
	name: Events.InteractionCreate,
	once: false,
	async execute(interaction: Interaction, client: Client) {
		if (interaction.isAutocomplete()) {
			await RunAutocomplete(interaction);
		} else if (interaction.isChatInputCommand()) {
			await Run(interaction, `/${interaction.commandName}`, client.commands.get(interaction.commandName));
		} else if (interaction.isContextMenuCommand()) {
			await Run(interaction, `the menu ${interaction.commandName}`, client.contextMenus.get(interaction.commandName));
		} else if (interaction.isMessageComponent()) {
			const [handlerId] = interaction.customId.split(":");
			if (COLLECTOR_BUTTONS.includes(handlerId)) return;
			if (interaction.isButton()) await Run(interaction, `the button ${handlerId}`, client.buttons.get(handlerId));
			else if (interaction.isStringSelectMenu()) await Run(interaction, `the select menu ${handlerId}`, client.selectMenus.get(handlerId));
		}
	},
};
