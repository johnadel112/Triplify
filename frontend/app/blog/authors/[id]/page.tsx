import { AuthorPageView, authorMetadata } from "@/components/blog/author-page";

// ISR: a public profile is rendered on its first visit and regenerated in the
// background at most once a minute. Later pages live at /page/[page] so this
// route never reads search params, which would force dynamic rendering.
export const revalidate = 60;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  return authorMetadata((await params).id, 1);
}

export default async function AuthorPage({ params }: Props) {
  return <AuthorPageView id={(await params).id} page={1} />;
}
