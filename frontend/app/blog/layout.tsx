/** The community pages (list, post, author) share the dusk palette of the
 * signed-in pages, so moving from /blog to /account/blog keeps one look. */
export default function BlogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="dusk-theme">{children}</div>;
}
