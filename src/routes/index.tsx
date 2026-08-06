import { createFileRoute } from "@tanstack/react-router";
import { Spreadsheet } from "@/components/spreadsheet/Spreadsheet";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { AuthProvider, useAuth } from "@/lib/auth/auth-store";
import { WorkbookProvider } from "@/lib/spreadsheet/workbook-store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "nextTsarabaSheets — Multi-Sheet Spreadsheet with RBAC" },
      {
        name: "description",
        content:
          "A spreadsheet with cross-sheet formulas, ranges, undo/redo, coded headers, role-based access, auto-locking sheets and audit logs.",
      },
      { property: "og:title", content: "nextTsarabaSheets — Multi-Sheet Spreadsheet with RBAC" },
      {
        property: "og:description",
        content:
          "Cross-sheet formulas, ranges, undo/redo, coded headers, role-based access, auto-locking sheets and audit logs.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Shell() {
  const { currentUser } = useAuth();
  if (!currentUser) return <LoginScreen />;
  return (
    <WorkbookProvider>
      <Spreadsheet />
    </WorkbookProvider>
  );
}

function Index() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
