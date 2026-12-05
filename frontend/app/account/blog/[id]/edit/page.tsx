import { OwnedEditor } from '@/components/blog/editor';
import { notFound } from 'next/navigation';
export const metadata = { title: 'Edit story' };
export default async function Page({ params }: {
    params: Promise<{
        id: string;
    }>;
}) { const { id } = await params; if (!/^[a-f0-9]{24}$/i.test(id))
    notFound(); return <OwnedEditor id={id}/>; }
