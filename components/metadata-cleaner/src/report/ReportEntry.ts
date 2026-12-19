import { ReportSeverity } from "./ReportSeverity";
import type { ChangeGroup, ChangeKind } from "../types";

export interface ReportEntry {
  filePath: string;
  group: ChangeGroup | "errors" | "conflicts" | "health";
  kind?: ChangeKind | "conflict" | "error" | "health";
  action: string;
  property?: string;
  oldProperty?: string;
  newProperty?: string;
  before?: unknown;
  after?: unknown;
  preservedValue?: unknown;
  message?: string;
  severity: ReportSeverity;
  sourceRule?: string;
}
