import type { Invite } from "discord.js";
import { Events } from "discord.js";
import { TrackInvite } from "../features/invites.js";

export default {
	name: Events.InviteCreate,
	once: false,
	execute(invite: Invite) {
		TrackInvite(invite);
	},
};
