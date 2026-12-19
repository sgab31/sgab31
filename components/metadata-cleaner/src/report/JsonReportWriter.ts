import { CleaningReport } from "./CleaningReport";
import type { RunReport } from "../types";

export class JsonReportWriter {
  write(report: RunReport | CleaningReport): string {
    const cleaningReport = report instanceof CleaningReport ? report : CleaningReport.fromRunReport(report);
    return JSON.stringify(cleaningReport, null, 2);
  }
}
