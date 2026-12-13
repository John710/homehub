import { createWriteHelpers } from "@/lib/db-write";
import { db, dialect } from "./index";
export const { insertReturning, updateReturning, deleteReturning } = createWriteHelpers(
  db,
  dialect,
  "provided",
);
