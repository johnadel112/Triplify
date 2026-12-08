"use client";
import Image from "next/image";
import { useState } from "react";
import { Dialog } from "./ui";
// Order is layout: the first two are the feature row, the rest the
// three-up row (see .destination-gallery in globals.css).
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
    position: "65% center",
    credit: "Martin Zangerl",
    source: "https://unsplash.com/photos/santorini-greece-BkRyuVMriHM",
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
    position: "center 40%",
    credit: "Nic Y-C",
    source: "https://unsplash.com/photos/kyoto-eRNWnwY63Cg",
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
    position: "center",
    credit: "Mateo Krossler",
    source:
      "https://unsplash.com/photos/a-scenic-lake-view-with-mountains-and-buildings-XdwS2lY-hz8",
  },
  {
    name: "Marrakech",
    region: "MOROCCO · THE RED CITY",
    image: "/images/marrakech.jpg",
    alt: "A carved and tiled courtyard arch above a still reflecting pool in Marrakech, Morocco",
    description: "Carved arches, cool water, a quieter hour.",
    story: "Step inside",
    detail:
      "Beyond the bustle of the medina, courtyards open onto tile, plaster and water. A reminder that some of the best places are found by walking through a doorway.",
    position: "center 55%",
    credit: "AlaDin Habboubi",
    source:
      "https://unsplash.com/photos/intricate-islamic-architecture-with-a-reflecting-pool-SZHAs2JyNtU",
  },
  {
    name: "Iceland",
    region: "ICELAND · THE SOUTH COAST",
    image: "/images/iceland.jpg",
    alt: "Aerial view of white surf breaking on a black sand beach in Iceland",
    description: "Black sand, white water, endless light.",
    story: "Go to the edge",
    detail:
      "Volcanic shores where the Atlantic meets the land in long white lines. Let the scale of the place set the pace of your days.",
    position: "center",
    credit: "Bernd Dittrich",
    source:
      "https://unsplash.com/photos/an-aerial-view-of-a-black-sand-beach-cI3StaUPYE8",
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
                style={{ objectPosition: destination.position }}
                sizes={
                  index === 0
                    ? "(max-width: 760px) 100vw, 60vw"
                    : "(max-width: 760px) 100vw, 34vw"
                }
              />
            </button>
            <div className="destination-caption">
              {/* Pulled up so it crosses the photo's bottom edge. */}
              <h3>{destination.name}</h3>
              <div className="destination-meta">
                <span className="section-kicker">
                  <span className="destination-index">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {destination.region}
                </span>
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
