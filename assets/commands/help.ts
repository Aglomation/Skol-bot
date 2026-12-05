import type { ChatInputCommandInteraction, PermissionsBitField } from "discord.js";
import { ApplicationCommandOptionType, ApplicationCommandType, EmbedBuilder, MessageFlags, SlashCommandBuilder } from "discord.js";
import { COLORS } from "../../utils/embeds.js";

// the most an embed description can hold
const MAX_DESCRIPTION_LENGTH = 4096;

type CommandJson = ReturnType<Command["data"]["toJSON"]>;

/**
 * Commands that need a permission (like the mod commands) are only shown to the people who can use them
 */
function CanUse(json: CommandJson, permissions: Readonly<PermissionsBitField> | null): boolean {
	const needed = json.default_member_permissions;
	if (!needed) return true;
	return !!permissions?.has(BigInt(needed));
}

/** The subcommands as "close · open · rename", groups as "verify clear" */
function ListSubcommands(json: CommandJson): string {
	if (!("options" in json) || !json.options) return "";

	const names = json.options.flatMap((option) => {
		if (option.type === ApplicationCommandOptionType.Subcommand) return [option.name];
		if (option.type === ApplicationCommandOptionType.SubcommandGroup) return (option.options ?? []).map((sub) => `${option.name} ${sub.name}`);
		return [];
	});

	return names.length > 0 ? `\n-# ${names.map((name) => `\`${name}\``).join(" · ")}` : "";
}

/** The Apps menu entries (right click on a member or a message) */
function ListContextMenus(interaction: ChatInputCommandInteraction): string {
	const menus = [...interaction.client.contextMenus.values()].map((menu) => menu.data.toJSON());
	const byType = (type: ApplicationCommandType) =>
		menus
			.filter((menu) => menu.type === type && CanUse(menu, interaction.memberPermissions))
			.map((menu) => `\`${menu.name}\``)
			.join(", ");

	const members = byType(ApplicationCommandType.User);
	const messages = byType(ApplicationCommandType.Message);
	return [members && `👤 Member: ${members}`, messages && `💬 Message: ${messages}`].filter(Boolean).join("\n");
}

const command: Command = {
	data: new SlashCommandBuilder().setName("help").setDescription("See what the bot can do"),

	async execute(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const lines = [...interaction.client.commands.values()]
			.map((registered) => registered.data.toJSON())
			.filter((json) => CanUse(json, interaction.memberPermissions))
			.sort((a, b) => a.name.localeCompare(b.name))
			.map((json) => `\`/${json.name}\` ${"description" in json ? json.description : ""}${ListSubcommands(json)}`);

		const menus = ListContextMenus(interaction);
		if (menus) lines.push(`\n**Right click → Apps**\n${menus}`);

		const embed = new EmbedBuilder()
			.setColor(COLORS.info)
			.setTitle("📖 Commands")
			.setDescription(lines.join("\n").slice(0, MAX_DESCRIPTION_LENGTH));

		await interaction.editReply({ embeds: [embed] });
	},
};

export default command;
