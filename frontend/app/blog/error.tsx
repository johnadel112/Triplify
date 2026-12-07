"use client";
import { PageContainer } from "@/components/ui";
export default function BlogError({ reset }: { reset: () => void }) {
  return (
    <PageContainer>
      <h1>Community unavailable</h1>
      <p>We could not load this page. Please try again.</p>
      <button className="button" onClick={reset}>
        Try again
      </button>
    </PageContainer>
  );
}
