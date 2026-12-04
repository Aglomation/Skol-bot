import type { AutocompleteInteraction, ButtonInteraction, ChatInputCommandInteraction, Client, ContextMenuCommandInteraction, Interaction, StringSelectMenuInteraction } from "discord.js";
import { Events, MessageFlags } from "discord.js";
import { Fail } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";

const ERROR_TEXT = "Something went wrong, try again.";

// buttons a command waits for itself with a collector, they have no handler here and that is fine
const COLLECTOR_BUTTONS = ["privacy_deleteme_", "modprev", "modnext"];

export default {
    name: Events.InteractionCreate,
    once: false,
    async execute(interaction: Interaction, client: Client) {
        if (interaction.isChatInputCommand()) {
            await handleChatInputCommand(interaction, client);
            return;
        }

        if (interaction.isContextMenuCommand()) {
            await handleContextMenu(interaction, client);
            return;
        }

        if (interaction.isAutocomplete()) {
            await handleAutocomplete(interaction, client);
            return;
        }

        if (interaction.isButton()) {
            await handleButton(interaction, client);
            return;
        }

        if (interaction.isStringSelectMenu()) {
            await handleSelectMenu(interaction, client);
        }
    },
};

async function handleChatInputCommand(interaction: ChatInputCommandInteraction, client: Client) {
    const command = client.commands.get(interaction.commandName);

    if (!command) {
        console.warn(`[Warning] No command matching ${interaction.commandName} was found.`);
        return;
    }

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(`[Error] Executing command ${interaction.commandName}:`, SafeError(error));

        if (interaction.replied || interaction.deferred) {
            await interaction.editReply(Fail(ERROR_TEXT)).catch(() => null);
        } else {
            await interaction.reply({ ...Fail(ERROR_TEXT), flags: MessageFlags.Ephemeral }).catch(() => null);
        }
    }
}

async function handleContextMenu(interaction: ContextMenuCommandInteraction, client: Client) {
    const contextMenu = client.contextMenus.get(interaction.commandName);

    if (!contextMenu) {
        console.warn(`[Warning] No context menu matching ${interaction.commandName} was found.`);
        return;
    }

    try {
        await contextMenu.execute(interaction);
    } catch (error) {
        console.error(`[Error] Executing context menu ${interaction.commandName}:`, SafeError(error));

        if (interaction.replied || interaction.deferred) {
            await interaction.editReply(Fail(ERROR_TEXT)).catch(() => null);
        } else {
            await interaction.reply({ ...Fail(ERROR_TEXT), flags: MessageFlags.Ephemeral }).catch(() => null);
        }
    }
}

async function handleAutocomplete(interaction: AutocompleteInteraction, client: Client) {
    const standaloneAutocomplete = client.autocompletes.get(interaction.commandName);

    if (standaloneAutocomplete) {
        try {
            await standaloneAutocomplete.execute(interaction);
        } catch (error) {
            console.error(`[Error] Executing standalone autocomplete for ${interaction.commandName}:`, SafeError(error));
        }
        return;
    }

    // Check the command file for autocomplete handler if no file found
    const command = client.commands.get(interaction.commandName);
    if (!command || typeof command.autocomplete !== "function") return;

    try {
        await command.autocomplete(interaction);
    } catch (error) {
        console.error(`[Error] Executing command autocomplete for ${interaction.commandName}:`, SafeError(error));
    }
}

async function handleButton(interaction: ButtonInteraction, client: Client) {
    const customId = interaction.customId.includes(":")
        ? interaction.customId.split(":")[0]
        : interaction.customId;

    if (COLLECTOR_BUTTONS.some((prefix) => customId.startsWith(prefix))) return;

    const buttonCommand = client.buttons.get(customId);

    if (!buttonCommand){
        console.warn(`[Warning] No button handler found for ${customId}.`);
        return;
    }

    try {
        await buttonCommand.execute(interaction);
    } catch (error) {
        console.error(`[Error] Executing button ${customId}:`, SafeError(error));
        await ReplyWithError(interaction);
    }
}

async function handleSelectMenu(interaction: StringSelectMenuInteraction, client: Client) {
    // custom ids look like <handler>:<step>:<earlier answers>, only the first part picks the handler
    const customId = interaction.customId.split(":")[0];

    const selectMenu = client.selectMenus.get(customId);

    if (!selectMenu) {
        console.warn(`[Warning] No select menu handler found for ${customId}.`);
        return;
    }

    try {
        await selectMenu.execute(interaction);
    } catch (error) {
        console.error(`[Error] Executing select menu ${customId}:`, SafeError(error));
        await ReplyWithError(interaction);
    }
}

// so the user gets an answer instead of "This interaction failed"
async function ReplyWithError(interaction: ButtonInteraction | StringSelectMenuInteraction) {
    if (interaction.replied || interaction.deferred) {
        await interaction.editReply({ ...Fail(ERROR_TEXT), components: [] }).catch(() => null);
        return;
    }
    await interaction.reply({ ...Fail(ERROR_TEXT), flags: MessageFlags.Ephemeral }).catch(() => null);
}
