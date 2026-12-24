import type { ChatInputCommandInteraction, PermissionsBitField } from "discord.js";
import { ApplicationCommandOptionType, ApplicationCommandType, EmbedBuilder, MessageFlags, SlashCommandBuilder } from "discord.js";
import { COLORS } from "../../utils/embeds.js";

type CommandJson = ReturnType<Command["data"]["toJSON"]>;

function CanUse(json: CommandJson, permissions: Readonly<PermissionsBitField> | null): boolean {
	const needed = json.default_member_permissions;
	if (!needed) return true;
	return !!permissions?.has(BigInt(needed));
}

function ListSubcommands(json: CommandJson): string {
	if (!("options" in json) || !json.options) return "";

	const names = json.options.flatMap((option) => {
		if (option.type === ApplicationCommandOptionType.Subcommand) return [option.name];
		if (option.type === ApplicationCommandOptionType.SubcommandGroup) return (option.options ?? []).map((sub) => `${option.name} ${sub.name}`);
		return [];
	});

	return names.length > 0 ? `\n-# ${names.map((name) => `\`${name}\``).join(" · ")}` : "";
}

function ListContextMenus(interaction: ChatInputCommandInteraction): string {
	const menus = [...interaction.client.contextMenus.values()].map((menu) => menu.data.toJSON());
	const byType = (type: ApplicationCommandType) =>
		menus
			.filter((menu) => menu.type === type && CanUse(menu, interaction.memberPermissions))
			.map((menu) => `\`${menu.name}\``)
			.join(", ");

	return `Member: ${byType(ApplicationCommandType.User)}\nMessage: ${byType(ApplicationCommandType.Message)}`;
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

		lines.push(`\n**Right click → Apps**\n${ListContextMenus(interaction)}`);

		const embed = new EmbedBuilder()
			.setColor(COLORS.info)
			.setTitle("Commands")
			.setDescription(lines.join("\n"));

		await interaction.editReply({ embeds: [embed] });
	},
};

export default command;
