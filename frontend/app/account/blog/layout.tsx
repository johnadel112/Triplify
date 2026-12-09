import { ProtectedRoute } from "@/components/protected-route";
export const dynamic = "force-dynamic";
export default function BlogAccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ProtectedRoute roles={["USER"]}>{children}</ProtectedRoute>;
}
