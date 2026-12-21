import PlayerCentre from "@/components/PlayerCentre";

export const metadata = { title: "Player" };

export const dynamic = "force-dynamic";
export default async function Page({ params }) {
  const { id } = await params;
  return <PlayerCentre key={id} id={id} />;
}
