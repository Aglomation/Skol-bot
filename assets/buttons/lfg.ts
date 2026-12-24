import { MessageFlags } from "discord.js";
import type { LfgSession, Signup } from "../../features/lfg.js";
import { ApplySignup, BuildEmbed, BuildRows, CancelSession, GetSession, IsActive, LFG_BUTTON_ID, SaveSessions, StartSession } from "../../features/lfg.js";
import { Fail, Info, Notice } from "../../utils/embeds.js";
import { IsStaff } from "../../utils/permissions.js";
import { Respond } from "../../utils/respond.js";

const SIGNUPS: Signup[] = ["join", "maybe", "leave"];

async function StartNow(interaction: GuildButtonInteraction, session: LfgSession): Promise<void> {
	await interaction.deferUpdate();
	await StartSession(interaction.client, session);
}

async function CallOff(interaction: GuildButtonInteraction, session: LfgSession): Promise<void> {
	// started before the update so a second click finds it cancelled, awaited after it so discord gets its answer in time
	const cancelling = CancelSession(interaction.client, session, interaction.user.id);
	await interaction.update({ embeds: [BuildEmbed({ ...session, status: "cancelled" })], components: [] });
	await cancelling;
}

async function TellPromoted({ channel }: GuildButtonInteraction, session: LfgSession, userId: string): Promise<void> {
	await channel
		?.send({
			content: `<@${userId}>`,
			embeds: [Notice("success", `A spot opened up in **${session.game}**, you're in!`)],
			allowedMentions: { users: [userId] },
			reply: { messageReference: session.id, failIfNotExists: false },
		})
		.catch(() => null);
}

async function SignUp(interaction: GuildButtonInteraction, session: LfgSession, signup: Signup): Promise<void> {
	const { outcome, promoted } = ApplySignup(session, interaction.user.id, signup);
	await SaveSessions();
	await interaction.update({ embeds: [BuildEmbed(session)], components: BuildRows(session) });

	if (outcome === "waitlist") await interaction.followUp({ ...Info("It's full, you're on the **waitlist**."), flags: MessageFlags.Ephemeral });
	if (promoted) await TellPromoted(interaction, session, promoted);
}

const button: Button = {
	data: { customId: LFG_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const session = await GetSession(interaction.message.id);
		if (!session || !IsActive(session)) {
			await Respond(interaction, Fail("This session is over."));
			return;
		}

		const action = interaction.customId.split(":")[1];
		const isHost = session.hostId === interaction.user.id;

		if (action === "start" || action === "cancel") {
			if (!isHost && !(await IsStaff(interaction.member))) await Respond(interaction, Fail("Only the host or the staff can do that."));
			else if (action === "start") await StartNow(interaction, session);
			else await CallOff(interaction, session);
			return;
		}

		const signup = SIGNUPS.find((name) => name === action);
		if (!signup) await Respond(interaction, Fail("Unknown button."));
		else if (isHost) await Respond(interaction, Fail("You're the host, press **Cancel** to call it off."));
		else await SignUp(interaction, session, signup);
	},
};

export default button;
