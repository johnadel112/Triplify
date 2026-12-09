import { notFound, permanentRedirect } from "next/navigation";
import { AuthorPageView, authorMetadata } from "@/components/blog/author-page";

// ISR, like the first page of the profile.
export const revalidate = 60;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ id: string; page: string }> };

async function readPage(params: Props["params"]) {
  const { id, page } = await params;
  if (!/^[1-9]\d{0,5}$/.test(page)) notFound();
  return { id, page: Number(page) };
}

export async function generateMetadata({ params }: Props) {
  const { id, page } = await readPage(params);
  return authorMetadata(id, page);
}

export default async function AuthorPagedPage({ params }: Props) {
  const { id, page } = await readPage(params);
  if (page === 1) permanentRedirect(`/blog/authors/${id}`);
  return <AuthorPageView id={id} page={page} />;
}
