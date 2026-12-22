// Finds listed words and phrases in what people write, also when they are disguised

const LOOKALIKE_LETTERS = "аеорсухіјѕԁһӏкмтнвαεικνορτυχγᴀʙᴄᴅᴇꜰɢɡʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢøæłß";
const PLAIN_LETTERS = "aeopcyxijsdhlkmthbaeiknoptuxyabcdefgghijklmnoprstuvwyzoälb";
const LOOKALIKES = new Map([...LOOKALIKE_LETTERS].map((letter, i) => [letter, PLAIN_LETTERS[i]]));

// 🇰, 🅺 and 🅚 spell words too, these are where each alphabet starts
const EMOJI_ALPHABETS = [0x1f1e6, 0x1f170, 0x1f150];

// "1" is left out, it can be an i or an l
const LEET: Record<string, string> = { "0": "o", "3": "e", "4": "a", "5": "s", "6": "g", "7": "t", "8": "b", "9": "g", "@": "a", $: "s", "€": "e" };

/** Words that can sit in the middle of a phrase without changing what it means */
const FILLERS = "fucking|fkn|fking|freaking|damn|the|fuck|just|pls|please|fan|jävla|bara|lite|snälla";

/** From this length the next word of a phrase can be written right after it, shorter ones would make other words */
const JOINABLE_LENGTH = 6;

function FromEmojiLetter(character: string): string {
	const code = character.codePointAt(0) ?? 0;
	const start = EMOJI_ALPHABETS.find((first) => code >= first && code < first + 26);
	return start === undefined ? character : String.fromCharCode("a".charCodeAt(0) + code - start);
}

/** The same text written with plain letters, punctuation is still there */
function Plain(text: string): string {
	return (
		[...text.normalize("NFKC")]
			.map(FromEmojiLetter)
			.join("")
			.toLowerCase()
			// links, custom emojis, mentions and hex colours have random letters in them
			.replace(/https?:\/\/\S+|<a?:\w+:\d+>|<[@#][!&]?\d+>|#[0-9a-f]{3,8}\b/g, " ")
			.normalize("NFD")
			// accents go, but the dots and rings of å ä ö are letters of their own
			.replace(/(?![\u030a\u0308])\p{M}/gu, "")
			.replace(/(?<!a)\u030a|(?<![ao])\u0308/g, "")
			.normalize("NFC")
			.replace(/\u2800/g, " ")
			// invisible characters and markdown that can be put inside a word
			.replace(/[\p{Cf}\u115f\u1160*~|`]/gu, "")
			.replace(/’/g, "'")
			.replace(/./gu, (character) => LOOKALIKES.get(character) ?? character)
	);
}

/** Every way the text can be read: with "1" as i or l, and with punctuation as a space or as nothing */
function Readings(plain: string): string[] {
	const readings = new Set<string>();

	for (const one of ["i", "l"]) {
		const letters = plain.replace(/\S+/g, (word) => {
			// only in words with letters in them, so numbers stay numbers
			if (!/\p{L}/u.test(word)) return word;
			return word.replace(/[03-9@$€]/g, (character) => LEET[character]).replace(/1/g, one).replace(/!(?=\p{L})/gu, "i");
		});

		for (const joined of [letters, letters.replace(/(?<=\p{L})[^\p{L}\s]+(?=\p{L})/gu, "")]) {
			const words = joined.replace(/[^\p{L}]+/gu, " ");
			// "k y s"
			readings.add(words.replace(/(?<!\p{L})(?:\p{L} ){2,}\p{L}(?!\p{L})/gu, (spelled) => spelled.replaceAll(" ", "")));
		}
	}

	return [...readings];
}

const Letters = (word: string): string => word.replace(/^[~*]+|\*$/g, "");

/** Any number of the same letter ("kyyys"), at least as many as the word has, å ä ö can be written without the dots */
function Stretchable(word: string): string {
	const splittable = word.startsWith("~");
	const runs = [...Letters(word).matchAll(/(.)\1*/g)].map(([run, letter]) => {
		const either = ({ å: "[åa]", ä: "[äa]", ö: "[öo]" })[letter] ?? letter;
		return splittable ? `${either}(?: ?${either}){${run.length - 1},}` : `${either}{${run.length},}`;
	});
	return runs.join(splittable ? " ?" : "");
}

/** Spelled exactly as written, only "|" means something */
const Exactly = (words: string): string =>
	Letters(words)
		.split(" ")
		.map((word) => `(?:${word})`)
		.join(" ");

const StartBoundary = (word: string): string => (/^~?\*/.test(word) ? "" : "(?<!\\p{L})");
const EndBoundary = (word: string): string => (word.endsWith("*") ? "" : "(?!\\p{L})");

/** "kill|hang yourself|urself": the words in order, each can be any of its alternatives */
function Pattern(entry: string): RegExp {
	const words = entry.split(" ").map((word) => word.split("|"));

	const source = words.map((alternatives, i) => {
		const bounded = alternatives.map((alternative) => {
			const start = i === 0 ? StartBoundary(alternative) : "";
			const end = i === words.length - 1 ? EndBoundary(alternative) : "";
			return `${start}${Stretchable(alternative)}${end}`;
		});
		const word = `(?:${bounded.join("|")})`;
		if (i === 0) return word;
		// "killyourself", but not "goodie" for "go die"
		const space = alternatives.every((alternative) => Letters(alternative).length >= JOINABLE_LENGTH) ? " ?" : " ";
		return `${space}(?:(?:${FILLERS}) ){0,2}${word}`;
	});

	return new RegExp(source.join(""), "u");
}

/**
 * An entry is a word or a phrase in lowercase, a * before or after a word lets it go on in that direction,
 * a ~ before it finds it with spaces in it too ("nig ger"), only for words whose parts aren't words themselves
 * @param allowed Real words that would be found otherwise, they are only allowed spelled exactly like this
 * @returns a function that gives what was found in a text, null if there is nothing
 */
export function CreateWordFilter(entries: string[], allowed: string[] = []): (text: string) => string | null {
	const patterns = entries.map(Pattern);
	const exceptions = new RegExp(allowed.map((words) => `${StartBoundary(words)}${Exactly(words)}${EndBoundary(words)}`).join("|") || "(?!)", "gu");

	return (text) => {
		for (const reading of Readings(Plain(text).replace(exceptions, " "))) {
			for (const pattern of patterns) {
				const found = pattern.exec(reading);
				if (found) return found[0].trim();
			}
		}
		return null;
	};
}
