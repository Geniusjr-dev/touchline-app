import { CompetitionDetail } from "@/components/admin/CompetitionAdminWorkspace";

export const metadata = { title: "Competition settings" };

export default async function Page({ params }) {
  const { id } = await params;
  return <CompetitionDetail id={id} />;
}
