import type {
	AutocompleteInteraction,
	ButtonInteraction,
	ChatInputCommandInteraction,
	Client,
	Collection,
	ContextMenuCommandBuilder,
	ContextMenuCommandInteraction,
	RESTPostAPIApplicationCommandsJSONBody,
	SlashCommandBuilder,
	StringSelectMenuInteraction,
} from "discord.js";
import type { userProfileTable } from "./db/schema.js";

// 1. Define the structures for your commands and components
declare global {
	interface Command {
		data:
			| SlashCommandBuilder
			| { name: string; toJSON: () => RESTPostAPIApplicationCommandsJSONBody };
		execute: (
			interaction: ChatInputCommandInteraction,
		) => Promise<void>;
		autocomplete?: (
			interaction: AutocompleteInteraction,
		) => Promise<void>;
	}
	interface ContextMenu {
		data: ContextMenuCommandBuilder;
		// a method and not a property, so a menu can ask for the message or the user version of the interaction
		execute(interaction: ContextMenuCommandInteraction): Promise<void>;
	}
	interface Button {
		data: { customId: string };
		execute: (interaction: ButtonInteraction) => Promise<void>;
	}
	interface Autocomplete {
		data: { name: string };
		execute: (
			interaction: AutocompleteInteraction,
		) => Promise<void>;
	}
	interface Repeating {
		data: {
			time: number | null;
			immediate: boolean;
			repeating: boolean;
			clockTime: string | null;
		};
		execute: (
			client: Client,
		) => Promise<void>;
	}
	interface SelectMenu {
		data: { customId: string };
		execute: (
			interaction: StringSelectMenuInteraction,
		) => Promise<void>;
	}
	type UserProfile = typeof userProfileTable.$inferSelect;
	type UserProfileKey = keyof UserProfile;
}

// 2. Extend the base Discord.js Client
declare module "discord.js" {
	export interface Client {
		commands: Collection<string, Command>;
		contextMenus: Collection<string, ContextMenu>;
		autocompletes: Collection<string, Autocomplete>;
		buttons: Collection<string, Button>;
		selectMenus: Collection<string, SelectMenu>;
	}
}
