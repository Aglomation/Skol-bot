import type { Guild } from "discord.js";
import { Colors, EmbedBuilder } from "discord.js";

// the channels the rules point to (2 kap. 1 och 2 §§, 3 kap. 4 § and the footer), the embed can't show channel mentions as links
export const MENTIONED_CHANNELS_MESSAGE =
	"**Channels mentioned in the rules:**\n2 kap. 1 och 2 §§: <#1497140071391039520>\n3 kap. 4 §: <#1497140071864864769>\nFooter: <#1499885683995840683>";

/** One chapter of the rules as its own embed, every § is one paragraph in the description */
function ChapterEmbed(title: string, paragraphs: string[]) {
	return new EmbedBuilder()
		.setTitle(title)
		.setDescription(paragraphs.join("\n\n"))
		.setColor(Colors.Red);
}

/**
 * The rules as one embed per chapter, send them together as `embeds: BuildRulesEmbeds(guild)`.
 * Discord allows 10 embeds and 6000 characters in total per message.
 * Remember to change the date in the footer when a rule changes.
 */
export function BuildRulesEmbeds(guild: Guild) {
	const intro = new EmbedBuilder()
		.setAuthor({ name: "Rules & Guidelines", iconURL: guild.iconURL() ?? undefined })
		.setDescription(
			`**By being a member of this server, you agree to follow these rules.**\n` +
			`We apply common sense; if you are intentionally being disruptive, "it wasn't explicitly in the rules" will not be an excuse.\n\n` +
			`**Note:** Penalties may be adjusted on a case-by-case basis at staff discretion.`
		)
		.setColor(Colors.Red);

	const conduct = ChapterEmbed("1 kap. CONDUCT & RESPECT", [
		`**1 § Harassment & Bullying:**\n` +
		`Zero tolerance for bullying, exclusion, or personal attacks. We do not tolerate racism, sexism, homophobia, transphobia, or any form of hate speech.\n` +
		`*Penalty:* Instant Permanent Ban for hate speech/severe attacks. For other harassment: (1-3d) Mute -> Permanent Ban.`,

		`**2 § Pronouns & Identity:**\n` +
		`Respect people's pronouns. Intentionally misgendering someone after being corrected is considered harassment.\n` +
		`*Penalty:* Verbal Correction -> Formal Warning -> 24h Mute. Continued non-compliance will result in a 31d ban.`,

		`**3 § Private Information (Doxxing):**\n` +
		`Never share someone else’s (or your own) personal data, addresses, or private social media handles without explicit consent. This includes sharing media (images/videos) of people without permission.\n` +
		`*Penalty:* Instant non-appealable Permanent Ban.`
	]);

	const content = ChapterEmbed("2 kap. CONTENT & MEDIA", [
		`**1 § NSFW & Mature Art:**\n` +
		`Sexual or pornographic content (images, text, links) is not allowed anywhere on this server. The line is intent, not how much skin or blood is shown. Art with nudity, blood, gore or other mature themes (figure drawing, anatomy, horror, film and animation projects) is only allowed in the Art channel and **must be spoiler-tagged with a clear content warning** saying what is hidden. If it is made to be arousing, it is not allowed, however artistic it is. Unsure? Ask a moderator first.\n` +
		`*Penalty:* Immediate Permanent Ban for explicit pornography. Removal / Warning / Mute depending on the content.`,

		`**2 § AI-Generated Material:**\n` +
		`No "AI-slop" in Art channel.\n` +
		`*Penalty:* Content removal -> Warning -> 1d Mute.`,

		`**3 § Illegal Activities:**\n` +
		`The distribution, advertisement, or encouragement of illegal acts, drugs, etc is strictly forbidden.\n` +
		`*Penalty:* Instant Ban.`,

		`**4 § Minors:**\n` +
		`Sexual content or sexualised talk involving minors is never allowed, including drawn, fictional or AI-generated characters who are or look underage. There is no artistic exception to this rule.\n` +
		`*Penalty:* Instant non-appealable Permanent Ban, reported to Discord and, where needed, the authorities.`
	]);

	const chat = ChapterEmbed("3 kap. CHAT & COMMUNICATION", [
		`**1 § Spam & Disruptions:**\n` +
		`No mass-pings, excessive caps, or emoji/image spamming. Screaming or playing loud music/noises in voice channels is prohibited.\n` +
		`*Penalty:* Verbal Warning -> Formal Warning -> Kick/Mute.`,

		`**2 § Politics:**\n` +
		`Please keep political and highly divisive real-world discussions out of public channels to maintain a welcoming atmosphere.\n` +
		`*Penalty:* Verbal Reminder -> (1-7d) Mute.`,

		`**3 § Correct Channels:**\n` +
		`Respect the purpose of each channel. Keep off-topic talk in general chat.\n` +
		`*Penalty:* Verbal Reminder -> (1-4h) Mute.`,

		`**4 § Self-Promotion:**\n` +
		`Advertising your own streams, projects, or other servers is only allowed in the self-promotion channel.\n` +
		`*Penalty:* Verbal Reminder -> (1-3d) Mute.`
	]);

	const membership = ChapterEmbed("4 kap. MEMBERSHIP", [
		`**1 § Profile Integrity:**\n` +
		`Your username and profile picture must not be offensive or impersonate others (including staff and bots).\n` +
		`*Penalty:* Request to change -> Kick.`
	]);

	const privacy = ChapterEmbed("5 kap. PRIVACY POLICY", [
		`**1 § Privacy Policy:**\n` +
		`\`/privacy policy\` to review the privacy policy.\n` +
		`The policy can also be found at https://gist.github.com/Aglomation/03bb1931386d59bc69fba53684e91953`,

		`**2 § Data Management:**\n` +
		`\`/privacy options\` to set your privacy preferences.\n` +
		`\`/privacy mydata\` to request a copy of your data.\n` +
		`\`/privacy deleteme\` to delete your data and revoke server access.`
	]).setFooter({
		text: "Please treat others with kindness and help us keep the vibes positive!\n" +
			"If you have any questions, contact a moderator or administrator.\n" +
			"If you see someone breaking the rules, open a ticket in #🚩・support!\n" +
			"These rules were last updated on 06/12/2026."
	});

	return [intro, conduct, content, chat, membership, privacy];
}