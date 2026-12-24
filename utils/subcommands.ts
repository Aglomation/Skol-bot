import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ChatInputCommandInteraction, RepliableInteraction } from "discord.js";
import { MessageFlags } from "discord.js";
import { HasPermission } from "./permissions.js";

export async function RunSubcommand(
	mainFileUrl: string,
	interaction: ChatInputCommandInteraction,
): Promise<void> {
	const subcommand = interaction.options.getSubcommand();
	const group = interaction.options.getSubcommandGroup(false) ?? "";

	// .ts in dev, .js after a build
	const { dir, ext } = path.parse(fileURLToPath(mainFileUrl));
	const { default: handler } = await import(pathToFileURL(path.join(dir, group, subcommand + ext)).href);
	await handler(interaction);
}

export async function StartStaffCommand(interaction: RepliableInteraction<"cached">, permission: bigint): Promise<boolean> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	return HasPermission(interaction, permission);
}
