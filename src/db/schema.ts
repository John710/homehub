import { dialect } from "./dialect";
import * as mysqlSchema from "./schema-mysql";
import * as pgSchema from "./schema-pg";
import * as sqliteSchema from "./schema-sqlite";

/**
 * The schema of the active dialect. The three copies are mechanical conversions
 * of one another (same tables and columns), so the app imports tables from here
 * and is typed against the sqlite shape; the runtime objects are the selected
 * dialect's own tables.
 */
const selected = dialect === "pg" ? pgSchema : dialect === "mysql" ? mysqlSchema : sqliteSchema;

export const schema = selected as unknown as typeof sqliteSchema;

export const user = schema.user;
export const session = schema.session;
export const account = schema.account;
export const verification = schema.verification;
export const twoFactor = schema.twoFactor;
export const page = schema.page;
export const widget = schema.widget;
export const integrationConnection = schema.integrationConnection;
export const invite = schema.invite;
export const setting = schema.setting;
export const containerStat = schema.containerStat;
export const systemStat = schema.systemStat;
export const statusSample = schema.statusSample;
export const imageUpdate = schema.imageUpdate;
export const notification = schema.notification;
export const pushSubscription = schema.pushSubscription;
export const notificationState = schema.notificationState;

export const apiKey = schema.apiKey;
