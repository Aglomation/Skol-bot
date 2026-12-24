import { GetPage } from "../utils/arrays.js";
import { PageButtons } from "../utils/components.js";
import { Info } from "../utils/embeds.js";
import { Plural } from "../utils/format.js";
import { InviteLeaderboard } from "./invites.js";

const PAGE_SIZE = 10;
export const INVITE_PAGE_BUTTON_ID = "inviteleaderboard";

export async function InviteLeaderboardPage(guildId: string, viewerId: string | undefined, wantedPage = 1) {
	const board = await InviteLeaderboard(guildId);
	const lines = board.map(([userId, count], index) => `**${index + 1}.** <@${userId}> · ${Plural(count, "invite")}`);
	const { shown, page, pageCount } = GetPage(lines, wantedPage, PAGE_SIZE);

	const own = lines[board.findIndex(([userId]) => userId === viewerId)];
	if (own && !shown.includes(own)) shown.push(`\n${own}`);

	const text = shown.join("\n") || "No invites counted yet.";
	if (pageCount === 1) return { ...Info(text, "Invite leaderboard"), components: [] };
	return { ...Info(text, `Invite leaderboard · Page ${page}/${pageCount}`), components: [PageButtons(INVITE_PAGE_BUTTON_ID, page, pageCount)] };
}
