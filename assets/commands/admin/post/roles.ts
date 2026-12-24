import type { Guild, GuildMember, Role, SlashCommandSubcommandBuilder } from "discord.js";
import { codeBlock, EmbedBuilder, LabelBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, TextInputStyle } from "discord.js";
import type { PanelRole } from "../../../../features/rolePanel.js";
import { MAX_PANEL_ROLES, RolePanelRows, SelfRoleProblem } from "../../../../features/rolePanel.js";
import { GetUsableChannel } from "../../../../utils/channels.js";
import { COLORS, Fail, Ok } from "../../../../utils/embeds.js";
import { CouldNot } from "../../../../utils/errorText.js";
import { Cut, SplitList } from "../../../../utils/format.js";
import { AskWithModal, TextInput } from "../../../../utils/modals.js";
import { HasPermission } from "../../../../utils/permissions.js";

const DEFAULT_TITLE = "Välj roller";
const SERVER_EMOJI = /^<a?:\w+:(\d+)>|^:(\w+):/;
const NORMAL_EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("roles").setDescription("Posts buttons people press to get or remove roles, a form opens");

function RolesModal(): ModalBuilder {
	const picks = new StringSelectMenuBuilder().setCustomId("picks").addOptions(
		{ label: "As many as they want", value: "many", default: true },
		{ label: "Only one", value: "one", description: "Picking a role removes the others on this message" },
	);

	return new ModalBuilder()
		.setTitle("New role buttons")
		.addLabelComponents(
			new LabelBuilder()
				.setLabel("Title")
				.setTextInputComponent(TextInput("title", TextInputStyle.Short, { maxLength: 100, placeholder: DEFAULT_TITLE })),
			new LabelBuilder()
				.setLabel("Text")
				.setDescription("Empty explains how the buttons work")
				.setTextInputComponent(TextInput("text", TextInputStyle.Paragraph, { maxLength: 1000 })),
			new LabelBuilder()
				.setLabel("Roles")
				.setDescription(`One per line, up to ${MAX_PANEL_ROLES}. Start with an emoji to put it on the button`)
				.setTextInputComponent(TextInput("roles", TextInputStyle.Paragraph, { maxLength: 3000, placeholder: "🎮 Gamer\n🎨 Artist\n:server_emoji: Music", required: true })),
			new LabelBuilder().setLabel("Roles per person").setStringSelectMenuComponent(picks),
		);
}

function SplitEmoji(line: string): { emoji: string | null; name: string } {
	const first = line.match(SERVER_EMOJI)?.[0] ?? [...new Intl.Segmenter().segment(line)][0].segment;
	if (!SERVER_EMOJI.test(first) && !NORMAL_EMOJI.test(first)) return { emoji: null, name: line };
	return { emoji: first, name: line.slice(first.length).trim() };
}

function FindEmoji({ client, emojis }: Guild, typed: string): string | null {
	const serverEmoji = typed.match(SERVER_EMOJI);
	if (!serverEmoji) return typed;
	const [, id, name] = serverEmoji;
	const found = id ? client.emojis.cache.get(id) : emojis.cache.find((emoji) => emoji.name === name);
	return found && found.available !== false ? found.toString() : null;
}

function FindRoles(guild: Guild, typed: string): Role[] {
	const id = typed.match(/^<@&(\d+)>$/)?.[1] ?? typed;
	const names = [typed, typed.replace(/^@/, "")].map((name) => name.toLowerCase());
	return [...guild.roles.cache.filter((role) => role.id === id || names.includes(role.name.toLowerCase())).values()];
}

function ReadLine(guild: Guild, line: string): PanelRole | Problem {
	const { emoji, name } = SplitEmoji(line);
	// the emoji can also be a part of the role's own name
	const exact = FindRoles(guild, line);
	const [role, another] = exact.length > 0 ? exact : FindRoles(guild, name);

	if (!role) return `I can't find the role \`${Cut(name || line, 100)}\`.`;
	if (another) return `There is more than one role called \`${role.name}\`, write the ID of the right one instead.`;
	if (!emoji || exact.length > 0) return { role };

	const usable = FindEmoji(guild, emoji);
	return usable ? { role, emoji: usable } : `I can't use the emoji \`${Cut(emoji, 100)}\`, it has to be from this server.`;
}

async function ReadRoles(member: GuildMember, text: string): Promise<PanelRole[] | Problem> {
	const lines = SplitList(text);
	if (lines.length === 0) return "Write at least one role.";
	if (lines.length > MAX_PANEL_ROLES) return `One message fits ${MAX_PANEL_ROLES} roles, post the rest in another.`;

	const picked: PanelRole[] = [];
	for (const line of lines) {
		const read = ReadLine(member.guild, line);
		if (typeof read === "string") return read;

		const { role } = read;
		if (picked.some((other) => other.role.id === role.id)) return `<@&${role.id}> is in the list twice.`;
		const problem = await SelfRoleProblem(role);
		if (problem) return `<@&${role.id}> ${problem}.`;
		if (member.id !== member.guild.ownerId && member.roles.highest.comparePositionTo(role) <= 0) {
			return `<@&${role.id}> isn't below your highest role.`;
		}
		picked.push(read);
	}
	return picked;
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await HasPermission(interaction, PermissionFlagsBits.ManageRoles))) return;

	const channel = await GetUsableChannel(interaction);
	if (!channel) return;

	const submitted = await AskWithModal(interaction, RolesModal());
	if (!submitted) return;
	await submitted.deferReply({ flags: MessageFlags.Ephemeral });

	const typed = submitted.fields.getTextInputValue("roles");
	const Refuse = (problem: string) => submitted.editReply(Fail(`${problem}\n-# This is your list, copy it and try again.\n${codeBlock(typed)}`));

	const roles = await ReadRoles(interaction.member, typed);
	if (typeof roles === "string") {
		await Refuse(roles);
		return;
	}

	const oneOnly = submitted.fields.getStringSelectValues("picks")[0] === "one";
	const embed = new EmbedBuilder()
		.setTitle(submitted.fields.getTextInputValue("title").trim() || DEFAULT_TITLE)
		.setDescription(
			submitted.fields.getTextInputValue("text").trim() ||
				(oneOnly ? "Tryck för att välja en. Tryck igen för att ta bort den." : "Tryck för att få en roll. Tryck igen för att ta bort den."),
		)
		.setColor(COLORS.info);

	try {
		const message = await channel.send({ embeds: [embed], components: RolePanelRows(roles, oneOnly) });
		await submitted.editReply(Ok(`[The role buttons](${message.url}) are up.`));
	} catch (error) {
		await Refuse(Cut(CouldNot("post the role buttons", error), 500));
	}
}
