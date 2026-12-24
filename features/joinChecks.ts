import type { GuildMember } from "discord.js";
import { Wait } from "../utils/async.js";
import { Attempt, SafeError } from "../utils/errorText.js";
import { SendLog } from "../utils/logChannel.js";
import type { NumberedAction } from "../utils/moderationManager.js";
import { GetActiveBan, GetActiveMute, TimeoutLength } from "../utils/moderationManager.js";
import { GetProfileStrict } from "../utils/profileManager.js";

const DATABASE_ATTEMPTS = 3;

const Log = (member: GuildMember, text: string) => SendLog(member.client, member.guild.id, text);

async function LoadProfile(member: GuildMember): Promise<UserProfile | null> {
	for (let attempt = 1; attempt <= DATABASE_ATTEMPTS; attempt++) {
		try {
			return await GetProfileStrict(member.id, member.guild.id);
		} catch (error) {
			console.error(`Could not check the ban list for ${member.id} (attempt ${attempt}):`, SafeError(error));
			if (attempt < DATABASE_ATTEMPTS) await Wait(attempt * 1000);
		}
	}

	await Log(member, `I couldn't check the ban list for <@${member.id}> because the database didn't answer, please check them by hand.`);
	return null;
}

export async function KickBanned(member: GuildMember, caughtWhen: string): Promise<boolean> {
	const problem = await Attempt("kick them", member.kick("User is banned"));
	await Log(member, `<@${member.id}> is on the ban list and ${caughtWhen}. ${problem ? `${problem}\nPlease do it by hand.` : "They were kicked."}`);
	return !problem;
}

async function PutMuteBack(member: GuildMember, { action, number }: NumberedAction): Promise<void> {
	const problem = await Attempt("put the mute back", member.timeout(TimeoutLength(action.until), "Mute is still active, they left and joined again"));
	await Log(member, `<@${member.id}> joined while muted (case #${number}). ${problem ? `${problem}\nPlease do it by hand.` : "The mute was put back."}`);
}

export async function CheckJoined(member: GuildMember): Promise<boolean> {
	const profile = await LoadProfile(member);
	if (GetActiveBan(profile)) {
		await KickBanned(member, "joined");
		return false;
	}

	const mute = GetActiveMute(profile);
	if (mute) await PutMuteBack(member, mute);
	return true;
}
