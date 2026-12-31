import { Download } from "../utils/http.js";

type Game = { id: string; name: string; aliases: string[]; icon_hash: string | null; cover_image_hash: string | null; themes: string[] };

const GAME_LIST_URL = "https://discord.com/api/v10/applications/detectable";
const NOT_FOR_SCHOOL = "Erotic";
// some of them are missing that theme
const NOT_FOR_SCHOOL_NAME = /hentai|\bsex\b|porn|nsfw/i;
const NICKNAMES: Record<string, string> = {
	apex: "Apex Legends",
	cs: "Counter-Strike 2",
	cs2: "Counter-Strike 2",
	lol: "League of Legends",
	mc: "Minecraft",
	overwatch2: "Overwatch",
	val: "VALORANT",
};

const logos = new Map<string, string>();

const Simplify = (name: string): string => name.toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu, "");

export async function RefreshGameLogos(): Promise<void> {
	const { data } = await Download<Game[]>(GAME_LIST_URL);
	const games = data.filter(({ name, themes, icon_hash, cover_image_hash }) => !themes.includes(NOT_FOR_SCHOOL) && !NOT_FOR_SCHOOL_NAME.test(name) && (icon_hash ?? cover_image_hash));

	const AddLogo = (name: string, { id, icon_hash, cover_image_hash }: Game) => {
		const key = Simplify(name);
		if (key && !logos.has(key)) logos.set(key, `https://cdn.discordapp.com/app-icons/${id}/${icon_hash ?? cover_image_hash}.png?size=128`);
	};

	logos.clear();
	for (const game of games) AddLogo(game.name, game);
	// after all the names, so another game's alias never takes a name
	for (const game of games) for (const alias of game.aliases) AddLogo(alias, game);
}

/** Looked up in the list the bot already has, what people type is never sent anywhere */
export function FindGameLogo(typed: string): string | null {
	const key = Simplify(typed);
	const name = Object.hasOwn(NICKNAMES, key) ? Simplify(NICKNAMES[key]) : key;
	return logos.get(name) ?? null;
}
