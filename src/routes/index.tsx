import { createFileRoute } from "@tanstack/react-router";
import { Spreadsheet } from "@/components/spreadsheet/Spreadsheet";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sheets MVP — Web Spreadsheet" },
      {
        name: "description",
        content:
          "A lightweight web spreadsheet with formulas, cell references, and live recalculation.",
      },
      { property: "og:title", content: "Sheets MVP — Web Spreadsheet" },
      {
        property: "og:description",
        content:
          "A lightweight web spreadsheet with formulas, cell references, and live recalculation.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  return <Spreadsheet />;
}
