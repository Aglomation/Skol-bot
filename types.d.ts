import type {
	AnySelectMenuInteraction,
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

declare global {
	interface Command {
		data:
			| SlashCommandBuilder
			| { name: string; toJSON: () => RESTPostAPIApplicationCommandsJSONBody };
		// a method and not a property, so a command can ask for a narrower interaction
		execute(interaction: ChatInputCommandInteraction): Promise<void>;
		autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
	}
	interface ContextMenu {
		data: ContextMenuCommandBuilder;
		execute(interaction: ContextMenuCommandInteraction): Promise<void>;
	}
	interface Button {
		data: { customId: string };
		execute(interaction: ButtonInteraction): Promise<void>;
	}
	interface Repeating {
		data: {
			time?: number; // milliseconds between the runs
			clockTime?: string; // "03:30"
			immediate?: boolean;
		};
		execute(client: Client): Promise<void>;
	}
	interface SelectMenu {
		data: { customId: string };
		execute(interaction: AnySelectMenuInteraction): Promise<void>;
	}
	type GuildCommandInteraction = ChatInputCommandInteraction<"cached">;
	type GuildButtonInteraction = ButtonInteraction<"cached">;
	type GuildSelectInteraction = StringSelectMenuInteraction<"cached">;
	/** Why it couldn't be done, in words for the person who tried */
	type Problem = string;
	type UserProfile = typeof userProfileTable.$inferSelect;
	type UserProfileKey = keyof UserProfile;
}

declare module "discord.js" {
	export interface Client {
		commands: Collection<string, Command>;
		contextMenus: Collection<string, ContextMenu>;
		buttons: Collection<string, Button>;
		selectMenus: Collection<string, SelectMenu>;
	}
}
