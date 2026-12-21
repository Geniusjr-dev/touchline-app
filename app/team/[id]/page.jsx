import TeamCentre from "@/components/TeamCentre";

export const metadata = { title: "Team" };

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  const tab = ["Overview", "Matches", "Table", "Stats", "Squad", "Trophies"].find((item) => item.toLowerCase() === query?.tab) || "Overview";
  return <TeamCentre key={`${id}:${tab}`} id={id} initialTab={tab} />;
}
