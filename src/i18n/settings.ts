import { defaultTimeZone, formats } from "./formats";
export const requestSettings = { formats, timeZone: defaultTimeZone() };

export async function preferredLocale(_headers:Headers):Promise<string|undefined>{return undefined;}
