import React, { useState } from "react";
import { LuPrinter } from "react-icons/lu";
import PrintableReport from "../components/report/PrintableReport";
import { decodeReport } from "../services/shareLink";
import { primaryBtn } from "./ResultPage";
import "./ReportPage.css";

/** Read-only report from a share link (#r=...). Nothing here touches local projects. */
const SharedReportPage = () => {
  const [result] = useState(() => decodeReport(window.location.hash));
  if (!result.ok) {
    return (
      <div className="max-w-xl">
        <p role="alert" className="text-lg font-semibold">This link is broken or incomplete. Ask the student to share it again.</p>
      </div>
    );
  }
  const { data } = result;
  return (
    <div className="max-w-3xl">
      <div className="no-print mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-muted p-3 text-sm">
        <span className="flex-1">
          Shared progress report · read only
          {data.generatedAt ? ` · generated ${new Date(data.generatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}
        </span>
        <button type="button" className={primaryBtn} onClick={() => window.print()}>
          <LuPrinter aria-hidden="true" className="h-4 w-4" /> Print
        </button>
      </div>
      <PrintableReport data={data} />
    </div>
  );
};

export default SharedReportPage;
