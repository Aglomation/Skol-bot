import fs from "node:fs";
import axios from "axios";
import type { Client } from "discord.js";
import { CITIES } from "../../utils/verifyOptions.js";

interface UnitsResponsePartial {
	valueType: string;
	value: string;
}

type SchoolData = Record<string, { id: string; studentCount: number }>;
type UnitCodes = { schoolUnitCode: number; medieGymnasietSchoolUnitCode?: number };

// The unit codes from skolverket, the keys are the same as in CITIES (utils/verifyOptions.ts)
// The name and the role id come from there so a city only has to be changed in one place
const UNIT_CODES: Record<string, UnitCodes> = {
	bor: { schoolUnitCode: 86888278 },
	got: { schoolUnitCode: 53231578 },
	hal: { schoolUnitCode: 47264019 },
	hel: { schoolUnitCode: 68240485 },
	jon: { schoolUnitCode: 18594470 },
	lin: { schoolUnitCode: 86787111 },
	lun: { schoolUnitCode: 51449748 },
	mal: { schoolUnitCode: 97931189 },
	nyk: { schoolUnitCode: 44285075 },
	sthn: { schoolUnitCode: 18106851 },
	sths: { schoolUnitCode: 46256929 },
	tro: { schoolUnitCode: 21400668 },
	vax: { schoolUnitCode: 17083056 },
	ore: { schoolUnitCode: 94207720 },
};

const CACHE_DIR = "./cache";
const CACHE_FILE = `${CACHE_DIR}/schools.json`;
const REQUEST_TIMEOUT_MS = 15000;

const repeating: Repeating = {
	data: {
		immediate: true,
		repeating: true,
		time: null,
		clockTime: "00:00",
	},
	async execute(_client: Client) {
		// it also runs on start, a cache from earlier is good enough until midnight
		if (fs.existsSync(CACHE_FILE) && new Date().getHours() !== 0) return;

		const schoolData = await GetAllSchoolData();

		fs.mkdirSync(CACHE_DIR, { recursive: true });

		// written to another file first and then renamed, so /stats never reads half of it
		fs.writeFileSync(`${CACHE_FILE}.tmp`, JSON.stringify(schoolData, null, 4));
		fs.renameSync(`${CACHE_FILE}.tmp`, CACHE_FILE);
	},
};

function LoadOldData(): SchoolData {
	try {
		return JSON.parse(fs.readFileSync(CACHE_FILE, "utf-8")) as SchoolData;
	} catch {
		return {};
	}
}

async function GetAllSchoolData(): Promise<SchoolData> {
	const oldData = LoadOldData();
	const schoolData: SchoolData = {};

	for (const city of CITIES) {
		const codes = UNIT_CODES[city.key];
		if (!codes || !city.roleId) continue;

		const studentCount = await GetPupilCount(codes);
		schoolData[city.label] = {
			id: city.roleId,
			// if skolverket didn't answer, the old number is better than a 0 that makes the stats look empty
			studentCount: studentCount ?? oldData[city.label]?.studentCount ?? 0,
		};
	}

	return schoolData;
}

/**
 * The number of pupils at a school unit
 * @returns null if skolverket couldn't be reached
 */
async function FetchPupils(schoolUnitCode: number): Promise<number | null> {
	try {
		const response = await axios.get(
			`https://api.skolverket.se/planned-educations/v4/school-units/${schoolUnitCode}/statistics/gy`,
			{ timeout: REQUEST_TIMEOUT_MS },
		);

		const data = response.data?.body?.totalNumberOfPupils?.[0] as UnitsResponsePartial | undefined;
		if (!data) return null;
		if (data.valueType !== "EXISTS") return 0;

		const numericValue = parseInt(data.value.replace(/\D/g, ""), 10);
		return Number.isNaN(numericValue) ? 0 : numericValue;
	} catch (error) {
		console.error(`Error fetching schooldata for ${schoolUnitCode}:`, error);
		return null;
	}
}

// a city can also have a media school unit, its pupils count for the same city
async function GetPupilCount(codes: UnitCodes): Promise<number | null> {
	const main = await FetchPupils(codes.schoolUnitCode);
	const media = codes.medieGymnasietSchoolUnitCode
		? await FetchPupils(codes.medieGymnasietSchoolUnitCode)
		: 0;

	if (main === null || media === null) return null;
	return main + media;
}

export default repeating;
