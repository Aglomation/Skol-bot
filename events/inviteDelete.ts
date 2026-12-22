import type { Invite } from "discord.js";
import { Events } from "discord.js";
import { NoteInviteDeleted } from "../features/invites.js";

export default {
	name: Events.InviteDelete,
	once: false,
	execute(invite: Invite) {
		NoteInviteDeleted(invite);
	},
};
