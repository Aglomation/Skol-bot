import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ChatInputCommandInteraction, RepliableInteraction } from "discord.js";
import { MessageFlags } from "discord.js";
import { Fail } from "./embeds.js";
import { SafeError } from "./errorText.js";
import { HasPermission } from "./permissions.js";
import { Respond } from "./respond.js";

export async function RunSubcommand(
	mainFileUrl: string,
	interaction: ChatInputCommandInteraction,
): Promise<void> {
	if (!interaction.inCachedGuild()) {
		await Respond(interaction, Fail("This command only works in a server."));
		return;
	}

	const subcommand = interaction.options.getSubcommand();
	const group = interaction.options.getSubcommandGroup(false);
	const name = group ? `${group} ${subcommand}` : subcommand;

	const folder = path.dirname(fileURLToPath(mainFileUrl));

	// .ts in dev, .js after a build
	const extension = path.extname(fileURLToPath(mainFileUrl)) || ".ts";
	const subPath = path.join(folder, group ?? "", subcommand + extension);

	try {
		const imported = await import(pathToFileURL(subPath).href);
		const handler = imported?.default;

		if (typeof handler !== "function") {
			await Respond(interaction, Fail(`Unknown subcommand: **${name}**`));
			return;
		}

		await handler(interaction);
	} catch (err) {
		console.error(`[Error] Running subcommand ${name}:`, SafeError(err));
		await Respond(interaction, Fail("Something went wrong, try again.")).catch(() => null);
	}
}

export async function StartStaffCommand(interaction: RepliableInteraction, permission: bigint): Promise<boolean> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	return HasPermission(interaction, permission);
}
