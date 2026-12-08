import Image from "next/image";
import type { ReactNode } from "react";

/* Sign in and Join Triplify: one photograph fills the page behind
   everything, softly blurred, with a welcome on one side and the form on a
   light card on the other. Styles: .auth-scene in app/globals.css. */
export function AuthScene({
  photo,
  location,
  eyebrow,
  title,
  intro,
  note,
  children,
}: {
  photo: string;
  location: string;
  eyebrow: string;
  title: ReactNode;
  intro: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-page auth-scene">
      <div className="auth-scene-backdrop" aria-hidden="true">
        <Image src={photo} alt="" fill priority sizes="100vw" />
      </div>
      <section className="auth-scene-message" aria-label="Welcome">
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        <p>{intro}</p>
      </section>
      <section className="auth-panel">
        <div className="auth-scene-card">
          {children}
          <p className="secure-note">{note}</p>
        </div>
      </section>
      <span className="auth-location">{location}</span>
    </div>
  );
}
