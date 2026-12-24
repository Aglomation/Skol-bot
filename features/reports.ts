import type { ActionRowBuilder } from "discord.js";
import { ButtonBuilder, ButtonStyle } from "discord.js";
import { Row } from "../utils/components.js";

export const REPORT_BUTTON_ID = "report";

export function ReportRow(reporterId: string, writerId: string | null, taken = false): ActionRowBuilder<ButtonBuilder> {
	const Id = (action: string) => [REPORT_BUTTON_ID, action, reporterId, writerId ?? "0"].join(":");
	return Row(
		new ButtonBuilder().setCustomId(Id("take")).setLabel(taken ? "Let go" : "Take it").setStyle(ButtonStyle.Secondary),
		new ButtonBuilder().setCustomId(Id("done")).setLabel("Done").setStyle(ButtonStyle.Success),
	);
}
