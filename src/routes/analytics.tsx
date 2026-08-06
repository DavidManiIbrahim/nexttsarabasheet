import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { AuthProvider, useAuth } from "@/lib/auth/auth-store";
import { WorkbookProvider } from "@/lib/spreadsheet/workbook-store";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics — nextTsarabaSheets" },
      {
        name: "description",
        content:
          "Daily, weekly, monthly and yearly charts, graphs and stats for your spreadsheet activity.",
      },
      { property: "og:title", content: "Analytics — nextTsarabaSheets" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: AnalyticsRoute,
});

function Shell() {
  const { currentUser } = useAuth();
  if (!currentUser) return <LoginScreen />;
  return (
    <WorkbookProvider>
      <AnalyticsPage />
    </WorkbookProvider>
  );
}

function AnalyticsRoute() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
