import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import { parseWorkbook, type Dataset } from "./dataset";

export const DATA_FILE = path.join(process.cwd(), "data", "revops_dataset.xlsx");

/** The single entry point every page uses to read data. Parsed once and cached. */
export async function getDataset(): Promise<Dataset> {
  "use cache";
  cacheLife("max");
  return parseWorkbook(await readFile(DATA_FILE));
}
