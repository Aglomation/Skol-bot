import type { ActionRowBuilder, AnySelectMenuInteraction, ButtonInteraction, MessageActionRowComponentBuilder } from "discord.js";
import {
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ContainerBuilder,
	PermissionFlagsBits,
	RoleSelectMenuBuilder,
	SeparatorBuilder,
	StringSelectMenuBuilder,
} from "discord.js";
import { LayoutMessage, Row, Text } from "../utils/components.js";
import type { ServerSettings } from "../utils/configManager.js";
import { GetFullServerConfig, UpdateServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { HasPermission } from "../utils/permissions.js";
import type { Setting } from "./serverSettings.js";
import { SETTINGS, ShowSetting, TEXT_CHANNELS } from "./serverSettings.js";

export const SETTINGS_PANEL_ID = "config";

const Button = (action: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(`${SETTINGS_PANEL_ID}:${action}`).setLabel(label).setStyle(style);

function ChangeRow({ name, type, label, channelTypes }: Setting): ActionRowBuilder<MessageActionRowComponentBuilder> {
	const pickId = `${SETTINGS_PANEL_ID}:set:${name}`;
	const placeholder = `Pick the ${label.toLowerCase()}`;
	if (type === "channel") return Row(new ChannelSelectMenuBuilder().setCustomId(pickId).setPlaceholder(placeholder).setChannelTypes(channelTypes ?? TEXT_CHANNELS));
	if (type === "role") return Row(new RoleSelectMenuBuilder().setCustomId(pickId).setPlaceholder(placeholder));
	if (type === "number") return Row(Button(`number:${name}`, "Change", ButtonStyle.Primary));
	return Row(Button(`on:${name}`, "Turn on", ButtonStyle.Success), Button(`off:${name}`, "Turn off", ButtonStyle.Danger));
}

export async function BuildSettingsPanel(guildId: string, picked?: Setting, news?: string) {
	const menu = new StringSelectMenuBuilder()
		.setCustomId(SETTINGS_PANEL_ID)
		.setPlaceholder("Pick a setting")
		.addOptions(SETTINGS.map((setting) => ({ label: setting.label, value: setting.name, default: setting === picked })));
	const box = new ContainerBuilder().setAccentColor(COLORS.info).addTextDisplayComponents(Text("### ⚙️ Server settings")).addActionRowComponents(Row(menu));
	const seeAll = Button("list", "See all");
	if (!picked) return LayoutMessage(box, Row(seeAll));

	const value = (await GetFullServerConfig(guildId))?.[picked.key];
	box
		.addSeparatorComponents(new SeparatorBuilder())
		.addTextDisplayComponents(Text(`**${picked.label}**\n-# ${picked.description}\nNow: ${ShowSetting(picked, value)}`))
		.addActionRowComponents(ChangeRow(picked));
	if (news) box.addTextDisplayComponents(Text(news));

	return LayoutMessage(box, Row(seeAll, Button(`clear:${picked.name}`, "Clear it", ButtonStyle.Danger).setDisabled(value == null)));
}

export async function BuildSettingsList(guildId: string) {
	const config = await GetFullServerConfig(guildId);
	const lines = SETTINGS.map((setting) => `**${setting.label}:** ${ShowSetting(setting, config?.[setting.key])}`);
	const box = new ContainerBuilder().setAccentColor(COLORS.info).addTextDisplayComponents(Text("### ⚙️ Server settings"), Text(lines.join("\n")));
	return LayoutMessage(box, Row(Button("home", "Back")));
}

export async function SaveSetting(guildId: string, setting: Setting, value: string | number | boolean | null) {
	const saved = await UpdateServerConfig(guildId, { [setting.key]: value } as ServerSettings);
	return BuildSettingsPanel(guildId, setting, saved ? "✅ Saved" : "❌ Couldn't save it, the database didn't answer. Try again in a moment.");
}

export const FindSetting = (name: string): Setting => SETTINGS.find((setting) => setting.name === name) as Setting;

// they can have lost it since they opened the panel
export const MayChangeSettings = (interaction: ButtonInteraction<"cached"> | AnySelectMenuInteraction<"cached">): Promise<boolean> =>
	HasPermission(interaction, PermissionFlagsBits.Administrator);
