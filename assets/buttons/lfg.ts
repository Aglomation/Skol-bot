import type { ButtonInteraction, GuildMember } from "discord.js";
import { MessageFlags } from "discord.js";
import type { Signup } from "../../features/lfg.js";
import {
	ApplySignup,
	BuildEmbed,
	BuildRows,
	CancelSession,
	GetSession,
	LFG_BUTTON_ID,
	SaveSessions,
	StartSession,
} from "../../features/lfg.js";
import { Fail, Info, Notice } from "../../utils/embeds.js";
import { IsStaff } from "../../utils/permissions.js";

const SIGNUPS: Signup[] = ["join", "maybe", "leave"];

const button: Button = {
	data: { customId: LFG_BUTTON_ID },
	async execute(interaction: ButtonInteraction) {
		const refuse = (text: string) => interaction.reply({ ...Fail(text), flags: MessageFlags.Ephemeral });

		const session = await GetSession(interaction.message.id);
		if (!session || (session.status !== "open" && session.status !== "started")) {
			await refuse("This session is over.");
			return;
		}

		const member = interaction.member as GuildMember;
		const action = interaction.customId.split(":")[1];
		const isHost = session.hostId === member.id;

		if (action === "start" || action === "cancel") {
			if (!isHost && !(await IsStaff(member))) {
				await refuse("Only the host or the staff can do that.");
				return;
			}

			if (action === "start") {
				await interaction.deferUpdate();
				await StartSession(interaction.client, session);
				return;
			}

			// CancelSession marks it cancelled before its first await, so a second click can't cancel it again (and ping everyone twice)
			// it isn't awaited yet so discord gets its answer right away, the save and the message to the players come after
			const cancelling = CancelSession(interaction.client, session, member.id);
			await interaction.update({ embeds: [BuildEmbed({ ...session, status: "cancelled" })], components: [] });
			await cancelling;
			return;
		}

		if (!SIGNUPS.includes(action as Signup)) {
			await refuse("Unknown button.");
			return;
		}
		if (isHost) {
			await refuse("You're the host, press **Cancel** to call it off.");
			return;
		}

		const result = ApplySignup(session, member.id, action as Signup);
		await SaveSessions();
		await interaction.update({ embeds: [BuildEmbed(session)], components: BuildRows(session) });

		if (result.outcome === "waitlist") {
			await interaction.followUp({ ...Info("It's full, you're on the **waitlist**."), flags: MessageFlags.Ephemeral });
		}
		if (result.promoted && interaction.channel?.isSendable()) {
			await interaction.channel
				.send({
					content: `<@${result.promoted}>`,
					embeds: [Notice("success", `A spot opened up in **${session.game}**, you're in!`)],
					allowedMentions: { users: [result.promoted] },
					reply: { messageReference: session.id, failIfNotExists: false },
				})
				.catch(() => null);
		}
	},
};

export default button;
