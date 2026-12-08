import Image from "next/image";
export function AuthStory({
  eyebrow,
  title,
  intro,
}: {
  eyebrow: string;
  title: string;
  intro: string;
}) {
  return (
    <section className="auth-story" aria-label="Travel inspiration">
      <Image
        className="auth-photo"
        src="/images/santorini.jpg"
        alt="Sunlit white terraces above the sea in Santorini, Greece"
        fill
        sizes="(max-width: 760px) 1px, 50vw"
      />
      <div className="auth-photo-shade" />
      <div className="auth-story-copy">
        <span className="eyebrow light">{eyebrow}</span>
        <h2>{title}</h2>
        <p>{intro}</p>
      </div>
      <span className="auth-location">Santorini, Greece</span>
    </section>
  );
}
