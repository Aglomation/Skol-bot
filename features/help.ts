import type { ApplicationCommandOptionType as OptionType, Client, PermissionsBitField } from "discord.js";
import { ApplicationCommandOptionType, ApplicationCommandType, ContainerBuilder, StringSelectMenuBuilder } from "discord.js";
import { LayoutMessage, Row, Text } from "../utils/components.js";
import { COLORS } from "../utils/embeds.js";

export const HELP_ID = "help";

type CommandJson = ReturnType<Command["data"]["toJSON"]>;
type Permissions = Readonly<PermissionsBitField> | null;
type Topic = { key: string; emoji: string; name: string; description: string; commands: string[] };

const TOPICS: Topic[] = [
	{ key: "school", emoji: "🎒", name: "School", description: "Weeks, breaks and deadlines", commands: ["week", "lov", "deadline"] },
	{ key: "fun", emoji: "🎮", name: "Fun", description: "Games, polls, giveaways and radio", commands: ["lfg", "poll", "giveaway", "radio", "random"] },
	{ key: "you", emoji: "👤", name: "You", description: "Roles, birthday, reminders and invites", commands: ["roles", "birthday", "remind", "invite"] },
	{ key: "voice", emoji: "🔊", name: "Voice", description: "Your own voice channel", commands: ["tempvc"] },
	{ key: "privacy", emoji: "🔒", name: "Tickets and privacy", description: "Get help, and see or delete your data", commands: ["ticket", "privacy"] },
];
const OTHER: Topic = { key: "other", emoji: "🔧", name: "Other", description: "Everything else", commands: [] };
const STAFF: Topic = { key: "staff", emoji: "🛡️", name: "Staff", description: "Moderation and settings", commands: [] };

function TopicOf(json: CommandJson): Topic {
	if (json.default_member_permissions) return STAFF;
	return TOPICS.find(({ commands }) => commands.includes(json.name)) ?? OTHER;
}

function CanUse(json: CommandJson, permissions: Permissions): boolean {
	const needed = json.default_member_permissions;
	return !needed || !!permissions?.has(BigInt(needed));
}

type Option = { type: OptionType; name: string; options?: Option[] };

function SubcommandNames(json: CommandJson): string[] {
	const options = ("options" in json ? (json.options ?? []) : []) as Option[];
	return options.flatMap(({ type, name, options: inner = [] }) => {
		if (type === ApplicationCommandOptionType.Subcommand) return [name];
		if (type === ApplicationCommandOptionType.SubcommandGroup) return inner.map((sub) => `${name} ${sub.name}`);
		return [];
	});
}

function DescribeCommand(json: CommandJson): string {
	const names = SubcommandNames(json);
	const title = `**/${json.name}** ${"description" in json ? json.description : ""}`;
	return names.length > 0 ? `${title}\n-# ${names.join(" · ")}` : title;
}

function ListContextMenus(client: Client, permissions: Permissions): string {
	const menus = client.contextMenus.map((menu) => menu.data.toJSON()).filter((menu) => CanUse(menu, permissions));
	const NamesOf = (type: ApplicationCommandType) => menus.filter((menu) => menu.type === type).map(({ name }) => `\`${name}\``).join(", ");
	return `**Right click → Apps**\nOn a member: ${NamesOf(ApplicationCommandType.User)}\nOn a message: ${NamesOf(ApplicationCommandType.Message)}`;
}

function VisibleTopics(permissions: Permissions): Topic[] {
	const isStaff = permissions?.has("ModerateMembers");
	return [...TOPICS, OTHER, ...(isStaff ? [STAFF] : [])];
}

function TopicMenu(topics: Topic[], picked?: Topic) {
	const options = topics.map((topic) => ({ value: topic.key, emoji: topic.emoji, label: topic.name, description: topic.description, default: topic === picked }));
	return Row(new StringSelectMenuBuilder().setCustomId(HELP_ID).setPlaceholder("Pick a topic").addOptions(options));
}

export function BuildHelpOverview(permissions: Permissions) {
	const box = new ContainerBuilder()
		.setAccentColor(COLORS.info)
		.addTextDisplayComponents(Text("### What do you need?"))
		.addActionRowComponents(TopicMenu(VisibleTopics(permissions)));
	return LayoutMessage(box);
}

export function BuildHelpTopic(client: Client, permissions: Permissions, key: string) {
	const topics = VisibleTopics(permissions);
	const topic = topics.find((candidate) => candidate.key === key) ?? OTHER;
	const lines = client.commands
		.map((command) => command.data.toJSON())
		.filter((json) => TopicOf(json) === topic && CanUse(json, permissions))
		.sort((a, b) => a.name.localeCompare(b.name))
		.map(DescribeCommand);
	if (topic === OTHER) lines.push(ListContextMenus(client, permissions));

	const box = new ContainerBuilder()
		.setAccentColor(COLORS.info)
		.addTextDisplayComponents(Text(`### ${topic.emoji} ${topic.name}`), Text(lines.join("\n")))
		.addActionRowComponents(TopicMenu(topics, topic));
	return LayoutMessage(box);
}
