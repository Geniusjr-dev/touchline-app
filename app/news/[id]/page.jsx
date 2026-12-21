import NewsArticle from '@/components/NewsArticle';
export const metadata = { title: "News" };

export const dynamic = 'force-dynamic';
export default async function Page({ params, searchParams }) {
  const { id } = await params;
  const from = (await searchParams)?.from;
  return <NewsArticle key={id} id={id} backHref={from === "following" ? "/following" : "/news"}/>;
}
