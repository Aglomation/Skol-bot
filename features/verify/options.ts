// max 25 per list, discord's limit for a menu

export type VerifyOption = {
	key: string;
	emoji?: string;
	label: string;
	roleId: string | null;
	alumni?: boolean;
};
export const CITIES: VerifyOption[] = [
	{ key: "bor", emoji: "✂️", label: "Borås", roleId: "1497160597220098148" },
	{ key: "got", emoji: "🐟", label: "Göteborg", roleId: "1497160590647623690" },
	{ key: "hal", emoji: "🍓", label: "Halmstad", roleId: "1497142973668917248" },
	{ key: "hel", emoji: "🏰", label: "Helsingborg", roleId: "1497142972477734962" },
	{ key: "jon", emoji: "🌊", label: "Jönköping", roleId: "1497142974889332836" },
	{ key: "kun", emoji: "🤴", label: "Kungsbacka", roleId: "1497142971643072545" },
	{ key: "lin", emoji: "🐯", label: "Linköping", roleId: "1497142969726271538" },
	{ key: "lun", emoji: "🎓", label: "Lund", roleId: "1497149407169089536" },
	{ key: "mal", emoji: "🌉", label: "Malmö", roleId: "1497142975552290888" },
	{ key: "nyk", emoji: "🔑", label: "Nyköping", roleId: "1497140788864225360" },
	{ key: "sthn", emoji: "🌟", label: "Stockholm Norra", roleId: "1497160592056647750" },
	{ key: "sths", emoji: "👑", label: "Stockholm Södra", roleId: "1497142976835747840" },
	{ key: "tro", emoji: "🧌", label: "Trollhättan", roleId: "1497160595823263804" },
	{ key: "vax", emoji: "🌳", label: "Växjö", roleId: "1497160595085066340" },
	{ key: "ore", emoji: "🦅", label: "Örebro", roleId: "1497160592866283631" },
];

const CLASSES: VerifyOption[] = [
	{ key: "ai", emoji: "🌐", label: "(AI) AI & Webbutveckling", roleId: "1497142963879280710" },
	{ key: "dd", emoji: "👨‍🔧", label: "(DD) Digital Design", roleId: "1497142967578923101" },
	{ key: "esport", emoji: "🎮", label: "(ES) E-sport", roleId: "1497140069872435215" },
	{ key: "foto", emoji: "📷", label: "(FF) Foto & Film", roleId: "1497140069872435214" },
	{ key: "grafisk", emoji: "🎨", label: "(GD) Grafisk Design", roleId: "1497140069872435213" },
	{ key: "musik", emoji: "🎶", label: "(MU) Musik", roleId: "1497140069872435212" },
	{ key: "spelgrafik", emoji: "🖼️", label: "(SG) Spelgrafik", roleId: "1497140069872435211" },
	{ key: "spelutv", emoji: "👾", label: "(SU) Spelutveckling", roleId: "1497140069872435210" },
	{ key: "other", emoji: "👨‍🏫", label: "Annat", roleId: null }, // teachers get their role from their email
];

export const YEARS: VerifyOption[] = [
	{ key: "26", emoji: "👶", label: "År 26", roleId: "1497140069843079226" },
	{ key: "25", emoji: "🧑", label: "År 25", roleId: "1497140069843079225" },
	{ key: "24", emoji: "🧓", label: "År 24", roleId: "1497140069843079224" },
	{ key: "23", emoji: "🪦", label: "År 23", roleId: "1497140069843079223", alumni: true },
	{ key: "22", emoji: "🪦", label: "År 22", roleId: "1498635283321852006", alumni: true },
	{ key: "21", emoji: "🪦", label: "År 21", roleId: "1586500709879124121", alumni: true },
	{ key: "20", emoji: "🪦", label: "År 20", roleId: "1586500732352331816", alumni: true },
	{ key: "other", emoji: "🦖", label: "Annat (lärare)", roleId: "1497140069843079221" },
];

// "other" is for teachers
export const STUDENT_YEARS = YEARS.filter((year) => year.key !== "other");

const PRONOUNS: VerifyOption[] = [
	{ key: "any", label: "Any", roleId: "1497140069843079219" },
	{ key: "hehim", label: "He/Him", roleId: "1497140069843079218" },
	{ key: "sheher", label: "She/Her", roleId: "1497140069805592745" },
	{ key: "theythem", label: "They/Them", roleId: "1497140069805592744" },
	{ key: "itits", label: "It/Its", roleId: "1502751426819129454" },
	{ key: "other", label: "Other/Ask", roleId: "1497140069805592743" },
];

export type VerifyStep = "city" | "class" | "year" | "pronouns";

type Question = {
	question: string;
	note?: string;
	placeholder: string;
	options: VerifyOption[];
	separatorRoleId: string;
};

// in the order they are asked
export const QUESTIONS: Record<VerifyStep, Question> = {
	city: { question: "Vilken stad går du i?", placeholder: "Välj din stad", options: CITIES, separatorRoleId: "1497140674435350639" },
	class: { question: "Vilken inriktning läser du?", placeholder: "Välj din inriktning", options: CLASSES, separatorRoleId: "1497140069872435218" },
	year: { question: "Vilken årskull går du i?", placeholder: "Välj ditt år", options: YEARS, separatorRoleId: "1497140069843079227" },
	pronouns: {
		question: "Vilka pronomen vill du använda?",
		note: "Välj flera, eller hoppa över.",
		placeholder: "Välj pronomen",
		options: PRONOUNS,
		separatorRoleId: "1497140069843079220",
	},
};
