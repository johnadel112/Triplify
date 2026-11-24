"use client";
import Image from "next/image";
import { useState } from "react";
import { Dialog } from "./ui";
const destinations = [
  {
    name: "Santorini",
    region: "GREECE · THE CYCLADES",
    image: "/images/santorini.jpg",
    alt: "White terraces above the sea in Santorini, Greece",
    description:
      "Whitewashed terraces. A sea without end. A slower kind of day.",
    story: "Follow the light",
    detail:
      "Imagine mornings overlooking the water and afternoons with nowhere to hurry. This coastal scene is a starting point for your own idea of an island escape.",
    credit: "Martin Zangerl",
    source: "https://unsplash.com/photos/santorini-greece-BkRyuVMriHM",
  },
  {
    name: "Lake Como",
    region: "ITALY · THE ITALIAN LAKES",
    image: "/images/lake-como.jpg",
    alt: "Villas and sailboats on Lake Como beneath green mountains",
    description: "Lakeside stillness, framed by mountains.",
    story: "Take the scenic way",
    detail:
      "Water, wooded slopes and elegant waterfronts. Let the setting inspire a journey with room for long conversations and a different view each morning.",
    credit: "Mateo Krossler",
    source:
      "https://unsplash.com/photos/a-scenic-lake-view-with-mountains-and-buildings-XdwS2lY-hz8",
  },
  {
    name: "Kyoto",
    region: "JAPAN · KANSAI",
    image: "/images/kyoto.jpg",
    alt: "Vermilion torii gates at Fushimi Inari Taisha in Kyoto, Japan",
    description: "A different rhythm. A sense of discovery.",
    story: "Notice the details",
    detail:
      "A pathway framed by vermilion gates at Fushimi Inari Taisha. An invitation to slow your pace, look a little closer, and let curiosity lead the way.",
    credit: "Nic Y-C",
    source: "https://unsplash.com/photos/kyoto-eRNWnwY63Cg",
  },
] as const;
export function DestinationGallery() {
  const [selected, setSelected] = useState<
    (typeof destinations)[number] | null
  >(null);
  return (
    <>
      <div className="destination-gallery">
        {destinations.map((destination, index) => (
          <article
            className={`destination destination-${index}`}
            key={destination.name}
          >
            <button
              className="destination-image"
              onClick={() => setSelected(destination)}
              aria-label={`Discover ${destination.name}`}
            >
              <Image
                src={destination.image}
                alt={destination.alt}
                fill
                sizes={
                  index === 0
                    ? "(max-width: 760px) 100vw, 60vw"
                    : "(max-width: 760px) 100vw, 40vw"
                }
              />
            </button>
            <div className="destination-caption">
              <span className="section-kicker">{destination.region}</span>
              <div className="destination-title">
                <h3>{destination.name}</h3>
                <button
                  className="link-button"
                  onClick={() => setSelected(destination)}
                  aria-label={`Read about ${destination.name}`}
                >
                  Discover
                </button>
              </div>
              <p>{destination.description}</p>
            </div>
          </article>
        ))}
      </div>
      {selected && (
        <Dialog title={selected.name} onClose={() => setSelected(null)}>
          <div className="destination-dialog-photo">
            <Image
              src={selected.image}
              alt={selected.alt}
              fill
              sizes="(max-width: 600px) 90vw, 540px"
            />
          </div>
          <span className="section-kicker">TRAVEL INSPIRATION</span>
          <h3>{selected.story}</h3>
          <p>{selected.detail}</p>
          <p className="field-hint">
            This is an editorial introduction, not a booking offer. Flight and
            hotel search are not available yet.
          </p>
          <a
            className="photo-credit"
            href={selected.source}
            target="_blank"
            rel="noreferrer"
          >
            Photography by {selected.credit} / Unsplash (opens in a new tab)
          </a>
        </Dialog>
      )}
    </>
  );
}
