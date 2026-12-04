import type { AutocompleteInteraction, ButtonInteraction, ChatInputCommandInteraction, Client, Interaction, StringSelectMenuInteraction } from "discord.js";
import { Events, MessageFlags } from "discord.js";
import { Fail } from "../utils/embeds.js";

// buttons a command waits for itself with a collector, they have no handler here and that is fine
const COLLECTOR_BUTTONS = ["privacy_deleteme_", "modprev", "modnext"];

const ERROR_TEXT = "Something went wrong, try again.";

export default {
    name: Events.InteractionCreate,
    once: false,
    async execute(interaction: Interaction, client: Client) {
        if (interaction.isChatInputCommand()) {
            await HandleChatInputCommand(interaction, client);
            return;
        }

        if (interaction.isAutocomplete()) {
            await HandleAutocomplete(interaction, client);
            return;
        }

        if (interaction.isButton()) {
            await HandleButton(interaction, client);
            return;
        }

        if (interaction.isStringSelectMenu()) {
            await HandleSelectMenu(interaction, client);
        }
    },
};

// custom ids look like <handler>:<extra data>, only the first part picks the handler
function HandlerId(customId: string): string {
    return customId.split(":")[0];
}

async function HandleChatInputCommand(interaction: ChatInputCommandInteraction, client: Client) {
    const command = client.commands.get(interaction.commandName);

    if (!command) {
        console.warn(`[Warning] No command matching ${interaction.commandName} was found.`);
        return;
    }

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(`[Error] Executing command ${interaction.commandName}:`, error);

        if (interaction.replied || interaction.deferred) {
            await interaction.editReply(Fail(ERROR_TEXT)).catch(() => null);
        } else {
            await interaction.reply({ ...Fail(ERROR_TEXT), flags: MessageFlags.Ephemeral }).catch(() => null);
        }
    }
}

async function HandleAutocomplete(interaction: AutocompleteInteraction, client: Client) {
    const standaloneAutocomplete = client.autocompletes.get(interaction.commandName);

    if (standaloneAutocomplete) {
        try {
            await standaloneAutocomplete.execute(interaction);
        } catch (error) {
            console.error(`[Error] Executing standalone autocomplete for ${interaction.commandName}:`, error);
        }
        return;
    }

    // no standalone file, so the command itself may handle its autocomplete
    const command = client.commands.get(interaction.commandName);
    if (!command || typeof command.autocomplete !== "function") return;

    try {
        await command.autocomplete(interaction);
    } catch (error) {
        console.error(`[Error] Executing command autocomplete for ${interaction.commandName}:`, error);
    }
}

async function HandleButton(interaction: ButtonInteraction, client: Client) {
    const customId = HandlerId(interaction.customId);

    if (COLLECTOR_BUTTONS.some((prefix) => customId.startsWith(prefix))) return;

    const buttonCommand = client.buttons.get(customId);

    if (!buttonCommand) {
        console.warn(`[Warning] No button handler found for ${customId}.`);
        return;
    }

    try {
        await buttonCommand.execute(interaction);
    } catch (error) {
        console.error(`[Error] Executing button ${customId}:`, error);
        await ReplyWithError(interaction);
    }
}

async function HandleSelectMenu(interaction: StringSelectMenuInteraction, client: Client) {
    const customId = HandlerId(interaction.customId);

    const selectMenu = client.selectMenus.get(customId);

    if (!selectMenu) {
        console.warn(`[Warning] No select menu handler found for ${customId}.`);
        return;
    }

    try {
        await selectMenu.execute(interaction);
    } catch (error) {
        console.error(`[Error] Executing select menu ${customId}:`, error);
        await ReplyWithError(interaction);
    }
}

// so the user gets an answer instead of "This interaction failed"
async function ReplyWithError(interaction: ButtonInteraction | StringSelectMenuInteraction) {
    const message = Fail(ERROR_TEXT);

    if (interaction.replied || interaction.deferred) {
        await interaction.editReply({ ...message, components: [] }).catch(() => null);
        return;
    }
    await interaction.reply({ ...message, flags: MessageFlags.Ephemeral }).catch(() => null);
}
